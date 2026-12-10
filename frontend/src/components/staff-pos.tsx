"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

type Service = { id: string; name: string; price: number };
type Barber = { id: string; name: string };
const rp = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");

export default function StaffPos({ token, user }: { token: string; user: { id: string; role: string } }) {
  const queryClient = useQueryClient();
  const isOwner = user.role === "OWNER";
  const [cart, setCart] = useState<Record<string, number>>({});
  const [selectedBarber, setSelectedBarber] = useState<string | null>(null);
  const [method, setMethod] = useState<"CASH" | "QRIS" | "TRANSFER">("CASH");
  const [customer, setCustomer] = useState("");
  const [error, setError] = useState("");
  const [toastText, setToastText] = useState("");
  const servicesQuery = useQuery({
    queryKey: ["services"],
    queryFn: () => apiRequest<Service[]>("GET", "/services", null),
  });
  const barbersQuery = useQuery({
    queryKey: isOwner ? ["barbers", "manage", user.id] : ["barbers", "public"],
    queryFn: () => apiRequest<Barber[]>("GET", isOwner ? "/barbers/manage" : "/barbers", isOwner ? token : null),
  });
  const transactionMutation = useMutation({
    mutationFn: (body: { barberId?: string; customerName?: string; method: string; items: { serviceId: string; qty: number }[] }) =>
      apiRequest("POST", "/transactions", token, body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["cashier", "transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["cashier", "report"] }),
      ]);
    },
  });
  const services = servicesQuery.data ?? [];
  const barbers = barbersQuery.data ?? [];
  const items = services.filter((service) => cart[service.id]);
  const total = items.reduce((sum, service) => sum + service.price * cart[service.id], 0);

  const pay = async () => {
    if (!items.length || transactionMutation.isPending || (isOwner && !selectedBarber)) return;
    setError("");
    try {
      await transactionMutation.mutateAsync({
        ...(isOwner && selectedBarber ? { barberId: selectedBarber } : {}),
        customerName: customer.trim() || undefined,
        method,
        items: items.map((service) => ({ serviceId: service.id, qty: cart[service.id] })),
      });
      setToastText(`Transaksi tersimpan: ${rp(total)}`);
      window.setTimeout(() => setToastText(""), 2200);
      setCart({});
      setCustomer("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan");
    }
  };

  return (
    <>
      <main>
        {isOwner && <>
          <h2>Kapster</h2>
          <div className="row">
            {barbers.map((barber) => <button key={barber.id} className={`chip ${selectedBarber === barber.id ? "on" : ""}`} onClick={() => setSelectedBarber(barber.id)}>{barber.name}</button>)}
            {!barbers.length && <p className="mute">{barbersQuery.isPending ? "Memuat kapster…" : barbersQuery.isError ? barbersQuery.error.message : "Belum ada kapster."}</p>}
          </div>
        </>}
        <h2>Layanan</h2>
        <div className="grid">
          {services.map((service) => <button key={service.id} className="svc" onClick={() => setCart((current) => ({ ...current, [service.id]: (current[service.id] || 0) + 1 }))}>
            <b>{service.name}</b><span>{rp(service.price)}</span>{cart[service.id] ? <i>{cart[service.id]}</i> : null}
          </button>)}
          {!services.length && <p className="mute">{servicesQuery.isPending ? "Memuat layanan…" : servicesQuery.isError ? servicesQuery.error.message : "Belum ada layanan."}</p>}
        </div>
        <div className="card">
          <h2>Pesanan</h2>
          {items.length ? items.map((service) => <div className="line" key={service.id}>
            <span>{service.name}</span>
            <span className="qty">
              <button aria-label="Kurangi" onClick={() => setCart((current) => {
                const qty = (current[service.id] || 0) - 1;
                const next = { ...current };
                if (qty <= 0) delete next[service.id]; else next[service.id] = qty;
                return next;
              })}>−</button>
              {cart[service.id]}
              <button aria-label="Tambah" onClick={() => setCart((current) => ({ ...current, [service.id]: (current[service.id] || 0) + 1 }))}>+</button>
            </span>
            <b>{rp(service.price * cart[service.id])}</b>
          </div>) : <p className="mute">Ketuk layanan di atas untuk memulai transaksi.</p>}
          <input placeholder="Nama pelanggan (opsional)" value={customer} onChange={(event) => setCustomer(event.target.value)} />
          <div className="row">
            {(["CASH", "QRIS", "TRANSFER"] as const).map((payment) => <button key={payment} className={`chip ${method === payment ? "on" : ""}`} onClick={() => setMethod(payment)}>{payment === "CASH" ? "Tunai" : payment}</button>)}
          </div>
          <div className="total"><span>Total</span><b>{rp(total)}</b></div>
          <button className="pay" disabled={!items.length || transactionMutation.isPending || (isOwner && !selectedBarber)} onClick={() => void pay()}>{items.length ? `Bayar ${rp(total)}` : "Bayar"}</button>
          {items.length > 0 && isOwner && !selectedBarber && <p className="mute">Pilih kapster dulu.</p>}
          {error && <p className="err">{error}</p>}
        </div>
      </main>
      <div className={`toast ${toastText ? "show" : ""}`} role="status">{toastText}</div>
    </>
  );
}
