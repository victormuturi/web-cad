
import asyncio
import uuid
import datetime
from datetime import datetime
import traceback
from typing import Dict, Any, Callable, Optional, List
from enum import Enum

class JobStatus(str, Enum):
    QUEUED = "queued"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"

class Job:
    def __init__(self, job_type: str, payload: Dict[str, Any], task_func: Callable):
        self.id = str(uuid.uuid4())
        self.type = job_type
        self.status = JobStatus.QUEUED
        self.payload = payload
        self.task_func = task_func # The actual function to run
        self.result = None
        self.error = None
        self.created_at = datetime.now()
        self.started_at: Optional[datetime] = None
        self.completed_at: Optional[datetime] = None

class JobManager:
    """
    Manages a queue of jobs and executes them with limited concurrency.
    """
    def __init__(self, max_concurrent_workers: int = 1):
        self.max_workers = max_concurrent_workers
        self.queue: asyncio.Queue = asyncio.Queue()
        self.jobs: Dict[str, Job] = {} # Registry
        self.active_workers = 0
        self.semaphore = asyncio.Semaphore(max_concurrent_workers)
        
    def start(self):
        """Starts the background worker loop."""
        asyncio.create_task(self._worker_loop())

    def submit_job(self, job_type: str, payload: Dict[str, Any], task_func: Callable) -> str:
        """
        Submits a new job. Returns job_id.
        """
        job = Job(job_type, payload, task_func)
        self.jobs[job.id] = job
        self.queue.put_nowait(job.id)
        print(f"[JobManager] Submitted job {job.id} ({job_type})")
        return job.id

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        if job_id not in self.jobs:
            return None
        
        job = self.jobs[job_id]
        return {
            "id": job.id,
            "type": job.type,
            "status": job.status,
            "result": job.result,
            "error": job.error,
            "created_at": job.created_at.isoformat(),
            "started_at": job.started_at.isoformat() if job.started_at else None,
            "completed_at": job.completed_at.isoformat() if job.completed_at else None
        }

    async def _worker_loop(self):
        print(f"[JobManager] Worker loop started with {self.max_workers} capability.")
        while True:
            job_id = await self.queue.get()
            
            async with self.semaphore: # Limit concurrency
                await self._process_job(job_id)
            
            self.queue.task_done()

    async def _process_job(self, job_id: str):
        job = self.jobs.get(job_id)
        if not job: return

        print(f"[JobManager] Starting job {job_id}...")
        job.status = JobStatus.PROCESSING
        job.started_at = datetime.now()

        try:
            # Execute the function. Delegate to thread if it's sync.
            if asyncio.iscoroutinefunction(job.task_func):
                result = await job.task_func(**job.payload)
            else:
                # Run sync function in threadpool
                loop = asyncio.get_running_loop()
                result = await loop.run_in_executor(None, lambda: job.task_func(**job.payload))
            
            job.result = result
            job.status = JobStatus.COMPLETED
            print(f"[JobManager] Job {job_id} COMPLETED.")
        except Exception as e:
            print(f"[JobManager] Job {job_id} FAILED: {e}")
            traceback.print_exc()
            job.error = str(e)
            job.status = JobStatus.FAILED
        finally:
            job.completed_at = datetime.now()

# Global Singleton
# Initialize with 2 workers to allow some parallelism but not total overload
job_manager = JobManager(max_concurrent_workers=6)
