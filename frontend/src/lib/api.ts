import axios from "axios";

type ApiMethod = "GET" | "POST" | "PATCH" | "DELETE";
type RequestMessages = { network?: string; forbidden?: string };

export class ApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const client = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000",
});

export async function apiRequest<T = unknown>(
  method: ApiMethod,
  path: string,
  token: string | null,
  body?: unknown,
  messages?: RequestMessages,
): Promise<T> {
  try {
    const response = await client.request<T>({
      method,
      url: path,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      data: body,
    });
    return response.data;
  } catch (error) {
    if (!axios.isAxiosError(error)) throw error;
    if (!error.response) {
      throw new ApiError(messages?.network || "Tidak bisa terhubung ke server.");
    }

    const status = error.response.status;
    const data: unknown = error.response.data;
    const message = data && typeof data === "object" && "message" in data
      ? data.message
      : undefined;
    const text = Array.isArray(message)
      ? message.join(", ")
      : typeof message === "string" ? message : "Terjadi kesalahan";
    throw new ApiError(status === 403 && messages?.forbidden ? messages.forbidden : text, status);
  }
}
