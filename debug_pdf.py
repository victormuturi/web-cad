
import asyncio
from backend.pdf_service import pdf_service

async def test_pdf():
    html = "<h1>Test</h1><p>This is a test PDF.</p>"
    try:
        pdf_bytes = await pdf_service.generate_pdf(html)
        with open("test_diagnostic.pdf", "wb") as f:
            f.write(pdf_bytes)
        print("Successfully generated test_diagnostic.pdf")
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    asyncio.run(test_pdf())
