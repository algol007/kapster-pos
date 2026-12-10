import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

test("Axios client sends tokens and exposes backend errors", async (t) => {
  const server = createServer((req, res) => {
    if (req.url === "/forbidden") {
      res.writeHead(403, { "content-type": "application/json" }).end(JSON.stringify({ message: "Forbidden" }));
    } else if (req.url === "/conflict") {
      res.writeHead(409, { "content-type": "application/json" }).end(JSON.stringify({ message: "Slot sudah terisi" }));
    } else if (req.url === "/validation") {
      res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ message: ["Nama wajib diisi", "Harga tidak valid"] }));
    } else {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          authorization: req.headers.authorization || null,
          body: body ? JSON.parse(body) : null,
        }));
      });
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  process.env.NEXT_PUBLIC_API_URL = `http://127.0.0.1:${server.address().port}`;
  const { apiRequest, ApiError } = await import("../src/lib/api.ts");

  assert.deepEqual(await apiRequest("POST", "/test", "staff-token", { qty: 2 }), {
    authorization: "Bearer staff-token",
    body: { qty: 2 },
  });
  assert.deepEqual(await apiRequest("GET", "/test", null), { authorization: null, body: null });
  await assert.rejects(apiRequest("GET", "/forbidden", "customer-token", undefined, { forbidden: "Akun bukan pelanggan" }),
    (error) => error instanceof ApiError && error.status === 403 && error.message === "Akun bukan pelanggan");
  await assert.rejects(apiRequest("POST", "/conflict", "customer-token"),
    (error) => error instanceof ApiError && error.status === 409 && error.message === "Slot sudah terisi");
  await assert.rejects(apiRequest("POST", "/validation", null),
    (error) => error instanceof ApiError && error.status === 400 && error.message === "Nama wajib diisi, Harga tidak valid");
  await new Promise((resolve) => server.close(resolve));
  await assert.rejects(apiRequest("GET", "/test", null),
    (error) => error instanceof ApiError && error.message === "Tidak bisa terhubung ke server.");
});
