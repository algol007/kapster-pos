"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";

type AuthData = {
  accessToken: string;
  user: { id: string; name: string; email: string; role: "CUSTOMER" | "OWNER" | "BARBER" };
};
type Audience = "customer" | "staff";
type Destination = "booking" | "history" | "resume" | "pos" | "dashboard";

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [audience, setAudience] = useState<Audience>("customer");
  const [destination, setDestination] = useState<Destination>("booking");
  const [register, setRegister] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("audience") === "staff") setAudience("staff");
    const next = params.get("next");
    if (next === "history" || next === "resume" || next === "pos" || next === "dashboard") setDestination(next);
  }, []);

  const authMutation = useMutation({
    mutationFn: (body: { email: string; password: string; name?: string; phone?: string }) =>
      apiRequest<AuthData>("POST", register ? "/auth/register" : "/auth/login", null, body),
  });

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (authMutation.isPending) return;
    setError("");
    try {
      const data = await authMutation.mutateAsync(
        register
          ? { name: name.trim(), email: email.trim(), password, ...(phone.trim() ? { phone: phone.trim() } : {}) }
          : { email: email.trim(), password },
      );
      if (audience === "customer" && data.user.role !== "CUSTOMER") throw new Error("Gunakan akun pelanggan.");
      if (audience === "staff" && data.user.role === "CUSTOMER") throw new Error("Gunakan akun owner atau kapster.");

      if (audience === "customer") {
        localStorage.setItem("bk.auth", JSON.stringify({ token: data.accessToken, user: data.user }));
        queryClient.removeQueries({ queryKey: ["bookings", "mine"] });
        router.replace(destination === "resume" ? "/booking?resume=1" : destination === "history" ? "/booking?tab=mine" : "/booking");
      } else {
        localStorage.setItem("kasir.auth", JSON.stringify({ token: data.accessToken }));
        queryClient.removeQueries({ queryKey: ["cashier"] });
        queryClient.removeQueries({ queryKey: ["barbers", "manage"] });
        router.replace(destination === "dashboard" && data.user.role === "OWNER" ? "/dashboard" : "/pos");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tidak dapat menyimpan sesi atau masuk.");
    }
  };

  return (
    <div className="wrap">
      <header className="app-header"><h1>{register ? "Buat akun" : "Masuk"}</h1></header>
      <div className="pole" />
      <div className="tabs">
        <button className={audience === "customer" ? "on" : ""} onClick={() => { setAudience("customer"); setRegister(false); setError(""); }}>Pelanggan</button>
        <button className={audience === "staff" ? "on" : ""} onClick={() => { setAudience("staff"); setRegister(false); setError(""); }}>Owner / kapster</button>
      </div>
      <form className="card login-form" onSubmit={(event) => void submit(event)}>
        <h2>{register ? "Daftar pelanggan" : audience === "staff" ? "Masuk kasir" : "Masuk pelanggan"}</h2>
        <p className="mute">{register ? "Daftar sekali untuk membuat booking." : audience === "staff" ? "Gunakan akun owner atau kapster." : "Masuk untuk melihat atau membuat booking."}</p>
        {register && <>
          <input aria-label="Nama" placeholder="Nama" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required />
          <input aria-label="No. WhatsApp (opsional)" placeholder="No. WhatsApp (opsional)" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
        </>}
        <input aria-label="Email" type="email" placeholder="Email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <input aria-label="Password" type="password" placeholder={register ? "Password (minimal 8 karakter)" : "Password"} autoComplete={register ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} required />
        {error && <p className="err" role="alert">{error}</p>}
        <button className="go" type="submit" disabled={authMutation.isPending}>{authMutation.isPending ? "Memproses…" : register ? "Daftar dan lanjut" : "Masuk"}</button>
        {audience === "customer" && <button className="link" type="button" onClick={() => { setRegister(!register); setError(""); }}>{register ? "Sudah punya akun? Masuk" : "Belum punya akun? Daftar"}</button>}
      </form>
      <Link href="/booking" className="link">Kembali ke booking</Link>
    </div>
  );
}
