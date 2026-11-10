// Typed Admin API Client — Calls protected NestJS Admin API endpoints
export interface AdminApiClientConfig {
  baseUrl: string;
  authToken?: string;
}

export class AdminApiClient {
  constructor(private readonly config: AdminApiClientConfig) {}

  public async getHealth(): Promise<{ status: string; timestamp: string }> {
    const res = await fetch(`${this.config.baseUrl}/health`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) throw new Error(`Admin API error: ${res.statusText}`);
    return res.json();
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.config.authToken) {
      headers["Authorization"] = `Bearer ${this.config.authToken}`;
    }
    return headers;
  }
}
