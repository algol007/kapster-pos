"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest, ApiError } from "@/lib/api";
import StaffDashboard from "@/components/staff-dashboard";
import StaffPos from "@/components/staff-pos";

type AuthUser = { id: string; name: string; role: "OWNER" | "BARBER" | "CUSTOMER" };

export default function StaffWorkspace({ section }: { section: "pos" | "dashboard" }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [headerDate, setHeaderDate] = useState("");
  const [error, setError] = useState("");

  const meQuery = useQuery({
    queryKey: ["cashier", "me"],
    queryFn: () => apiRequest<AuthUser>("GET", "/auth/me", token),
    enabled: !!token,
  });
  const user = meQuery.data;

  useEffect(() => {
    setHeaderDate(new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" }));
    try {
      const saved = JSON.parse(localStorage.getItem("kasir.auth") || "null") as { token: string } | null;
      if (saved?.token) setToken(saved.token);
    } catch {
      setError("Tidak dapat membaca sesi. Silakan masuk kembali.");
    }
    setAuthReady(true);
  }, []);

  const logout = () => {
    try {
      localStorage.removeItem("kasir.auth");
      setToken(null);
      queryClient.removeQueries({ queryKey: ["cashier"] });
      queryClient.removeQueries({ queryKey: ["barbers", "manage"] });
      router.push("/login?audience=staff");
    } catch {
      setError("Tidak dapat menghapus sesi. Coba lagi.");
    }
  };

  if (!token || !user || user.role === "CUSTOMER") {
    return (
      <div className="wrap">
        <header className="app-header"><h1>Kasir Barber</h1><p>{headerDate}</p></header>
        <div className="pole" />
        <div className="card">
          <h2>Masuk kasir</h2>
          <p className="mute">Gunakan akun owner atau kapster.</p>
          {(error || meQuery.error) && <p className="err">{error || (meQuery.error instanceof ApiError && meQuery.error.status === 401 ? "Sesi berakhir. Silakan masuk kembali." : meQuery.error?.message)}</p>}
          {(!authReady || (token && meQuery.isPending))
            ? <p className="mute">Memuat akun…</p>
            : <Link className="go link-button" href={`/login?audience=staff&next=${section}`}>Masuk</Link>}
        </div>
      </div>
    );
  }

  if (section === "dashboard" && user.role !== "OWNER") {
    return <div className="wrap"><header className="app-header"><h1>Dashboard</h1></header><div className="pole" /><div className="card"><p className="err">Dashboard hanya tersedia untuk owner.</p><Link className="link" href="/pos">Buka kasir</Link></div></div>;
  }

  return (
    <div className="wrap">
      <header className="app-header">
        <div><h1>{section === "dashboard" ? "Dashboard" : "Kasir Barber"}</h1><p>{headerDate}</p></div>
        <button className="del" onClick={logout}>{user.name} · Keluar</button>
      </header>
      <div className="pole" />
      {error && <p className="err">{error}</p>}
      {section === "pos"
        ? <StaffPos token={token} user={user} />
        : <StaffDashboard token={token} userId={user.id} />}
      <nav className="app-nav" aria-label="Navigasi kasir">
        <Link className={section === "pos" ? "on" : ""} href="/pos">Kasir</Link>
        {user.role === "OWNER" && <Link className={section === "dashboard" ? "on" : ""} href="/dashboard">Dashboard</Link>}
      </nav>
    </div>
  );
}
