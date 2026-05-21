
// Basic client for Local Ollama instance
// Default: http://localhost:11434

export interface LLMResponse {
    response: string;
    done: boolean;
}

export class LocalLLM {
    private static baseUrl = 'http://localhost:11434';
    private static model = 'llama3';

    static async isAvailable(): Promise<boolean> {
        try {
            const res = await fetch(`${this.baseUrl}/api/tags`);
            return res.status === 200;
        } catch (_) { // eslint-disable-line @typescript-eslint/no-unused-vars
            return false;
        }
    }

    static async generate(prompt: string, context: string): Promise<string> {
        try {
            const res = await fetch(`${this.baseUrl}/api/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: this.model,
                    prompt: `Context: ${context}\n\nTask: ${prompt}`,
                    stream: false
                })
            });

            if (!res.ok) throw new Error('Ollama error');

            const data = await res.json() as LLMResponse;
            return data.response;
        } catch (e) {
            console.error('AI Error:', e);
            return "AI currently unavailable (Check if Ollama is running).";
        }
    }
}
