"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

type Service = { id: string; name: string; price: number; durationMin: number };
type Barber = { id: string; name: string; commissionPercent?: number };
type Transaction = {
  id: string; createdAt: string; customerName: string | null; method: string; total: number;
  barber: Barber; items: { name: string; qty: number }[];
};
type Report = {
  count: number; total: number; average: number; commission: number; afterCommission: number;
  byMethod: Record<string, number>;
  byBarber: { barberId: string; name: string; count: number; total: number; commission: number }[];
};
const rp = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export default function StaffDashboard({ token, userId }: { token: string; userId: string }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"lap" | "atur">("lap");
  const [day, setDay] = useState("");
  const [toastText, setToastText] = useState("");
  const [newServiceName, setNewServiceName] = useState("");
  const [newServicePrice, setNewServicePrice] = useState("");
  const [newServiceDuration, setNewServiceDuration] = useState("30");
  const [newBarberName, setNewBarberName] = useState("");
  const [newBarberCommission, setNewBarberCommission] = useState("40");

  useEffect(() => { setDay(dateKey(new Date())); }, []);
  const servicesQuery = useQuery({
    queryKey: ["services"],
    queryFn: () => apiRequest<Service[]>("GET", "/services", null),
  });
  const barbersQuery = useQuery({
    queryKey: ["barbers", "manage", userId],
    queryFn: () => apiRequest<Barber[]>("GET", "/barbers/manage", token),
  });
  const transactionsQuery = useQuery({
    queryKey: ["cashier", "transactions", userId, day],
    queryFn: () => apiRequest<Transaction[]>("GET", `/transactions?date=${encodeURIComponent(day)}`, token),
    enabled: !!day,
  });
  const reportQuery = useQuery({
    queryKey: ["cashier", "report", userId, day],
    queryFn: () => apiRequest<Report>("GET", `/reports/daily?date=${encodeURIComponent(day)}`, token),
    enabled: !!day,
  });
  const deleteTransactionMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/transactions/${id}`, token),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["cashier", "transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["cashier", "report"] }),
      ]);
    },
  });
  const catalogMutation = useMutation({
    mutationFn: ({ resource, method, id, body }: {
      resource: "services" | "barbers"; method: "POST" | "PATCH" | "DELETE"; id?: string; body?: object;
    }) => apiRequest(method, `/${resource}${id ? `/${id}` : ""}`, token, body),
    onSuccess: async (_data, variables) => { await queryClient.invalidateQueries({ queryKey: [variables.resource] }); },
  });
  const services = servicesQuery.data ?? [];
  const barbers = barbersQuery.data ?? [];
  const transactions = transactionsQuery.data ?? [];
  const report = reportQuery.data;

  const toast = (message: string) => {
    setToastText(message);
    window.setTimeout(() => setToastText(""), 2200);
  };
  const addService = async () => {
    const price = Number(newServicePrice);
    const durationMin = Number(newServiceDuration);
    if (!newServiceName.trim() || !Number.isFinite(price) || price < 0 || !Number.isFinite(durationMin) || durationMin < 5) {
      toast("Isi nama, harga, dan durasi layanan");
      return;
    }
    try {
      await catalogMutation.mutateAsync({ resource: "services", method: "POST", body: { name: newServiceName.trim(), price, durationMin } });
      setNewServiceName(""); setNewServicePrice(""); setNewServiceDuration("30");
      toast("Layanan ditambahkan");
    } catch (e) { toast(e instanceof Error ? e.message : "Terjadi kesalahan"); }
  };
  const addBarber = async () => {
    const commissionPercent = Number(newBarberCommission);
    if (!newBarberName.trim() || !Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) {
      toast("Isi nama dan komisi 0 sampai 100");
      return;
    }
    try {
      await catalogMutation.mutateAsync({ resource: "barbers", method: "POST", body: { name: newBarberName.trim(), commissionPercent } });
      setNewBarberName(""); setNewBarberCommission("40");
      toast("Kapster ditambahkan");
    } catch (e) { toast(e instanceof Error ? e.message : "Terjadi kesalahan"); }
  };
  const editCatalog = async (resource: "services" | "barbers", id: string, body: object, input: HTMLInputElement, previousValue: string) => {
    try {
      await catalogMutation.mutateAsync({ resource, method: "PATCH", id, body });
    } catch (e) {
      input.value = previousValue;
      toast(e instanceof Error ? e.message : "Terjadi kesalahan");
    }
  };
  const removeCatalog = async (resource: "services" | "barbers", id: string) => {
    if (!window.confirm(resource === "services" ? "Hapus layanan ini?" : "Hapus kapster ini?")) return;
    try { await catalogMutation.mutateAsync({ resource, method: "DELETE", id }); }
    catch (e) { toast(e instanceof Error ? e.message : "Terjadi kesalahan"); }
  };
  const removeTransaction = async (id: string) => {
    if (!window.confirm("Hapus transaksi ini?")) return;
    try { await deleteTransactionMutation.mutateAsync(id); toast("Transaksi dihapus"); }
    catch (e) { toast(e instanceof Error ? e.message : "Terjadi kesalahan"); }
  };

  return (
    <>
      <div className="tabs">
        <button className={tab === "lap" ? "on" : ""} onClick={() => setTab("lap")}>Laporan</button>
        <button className={tab === "atur" ? "on" : ""} onClick={() => setTab("atur")}>Atur</button>
      </div>
      {tab === "lap" ? <main>
        <input type="date" value={day} aria-label="Tanggal laporan" onChange={(event) => setDay(event.target.value)} />
        {report ? <>
          <div className="card">
            <div className="mute">Omzet</div><div className="big">{rp(report.total)}</div>
            <div className="stats">
              <div>Transaksi<b>{report.count}</b></div><div>Rata-rata<b>{rp(report.average)}</b></div>
              <div>Komisi kapster<b>{rp(report.commission)}</b></div><div>Setelah komisi<b>{rp(report.afterCommission)}</b></div>
            </div>
          </div>
          <div className="card"><h2>Per metode bayar</h2>
            {Object.entries(report.byMethod).map(([payment, amount]) => <div className="tr" style={{ gridTemplateColumns: "1fr auto" }} key={payment}><span>{payment}</span><b>{rp(amount)}</b></div>)}
          </div>
          <div className="card"><h2>Per kapster</h2>
            <div className="tr h"><span>Nama</span><span>Omzet</span><span>Komisi</span></div>
            {report.byBarber.map((row) => <div className="tr" key={row.barberId}><span>{row.name} ({row.count})</span><span>{rp(row.total)}</span><b>{rp(row.commission)}</b></div>)}
          </div>
          <div className="card"><h2>Riwayat transaksi</h2>
            {transactions.map((transaction) => <div className="tx" key={transaction.id}>
              <div className="top"><b>{new Date(transaction.createdAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} · {transaction.customerName || "Pelanggan"}</b><b>{rp(transaction.total)}</b></div>
              <small>{transaction.items.map((item) => `${item.name}${item.qty > 1 ? ` ×${item.qty}` : ""}`).join(", ")} · {transaction.barber.name} · {transaction.method}</small><br />
              <button className="del" disabled={deleteTransactionMutation.isPending} onClick={() => void removeTransaction(transaction.id)}>Hapus transaksi</button>
            </div>)}
            {transactionsQuery.isError ? <p className="err">{transactionsQuery.error.message}</p> : transactionsQuery.isPending ? <p className="mute">Memuat transaksi…</p> : !transactions.length && <p className="mute">Belum ada transaksi di tanggal ini.</p>}
          </div>
        </> : reportQuery.isError ? <p className="err">{reportQuery.error.message}</p> : <p className="mute">Memuat laporan…</p>}
      </main> : <main>
        <div className="card">
          <h2>Layanan</h2>
          {servicesQuery.isError && <p className="err">{servicesQuery.error.message}</p>}
          {services.map((service) => <div className="ed" key={service.id}>
            <input key={service.name} aria-label="Nama layanan" defaultValue={service.name} onBlur={(event) => {
              if (event.currentTarget.value !== service.name) void editCatalog("services", service.id, { name: event.currentTarget.value }, event.currentTarget, service.name);
            }} />
            <input key={service.price} aria-label="Harga" type="number" min="0" step="1000" defaultValue={service.price} onBlur={(event) => {
              const price = Math.max(0, Number(event.currentTarget.value) || 0);
              if (price !== service.price) void editCatalog("services", service.id, { price }, event.currentTarget, String(service.price));
            }} />
            <button onClick={() => void removeCatalog("services", service.id)}>Hapus</button>
          </div>)}
          <div className="ed"><input placeholder="Layanan baru" value={newServiceName} onChange={(event) => setNewServiceName(event.target.value)} /><input type="number" min="0" placeholder="Harga" value={newServicePrice} onChange={(event) => setNewServicePrice(event.target.value)} /><span /></div>
          <input style={{ marginTop: 8 }} type="number" min="5" max="480" placeholder="Durasi (menit)" value={newServiceDuration} onChange={(event) => setNewServiceDuration(event.target.value)} />
          <button className="add" disabled={catalogMutation.isPending} onClick={() => void addService()}>Tambah layanan</button>
        </div>
        <div className="card">
          <h2>Kapster dan komisi (%)</h2>
          {barbersQuery.isError && <p className="err">{barbersQuery.error.message}</p>}
          {barbers.map((barber) => <div className="ed" key={barber.id}>
            <input key={barber.name} aria-label="Nama kapster" defaultValue={barber.name} onBlur={(event) => {
              if (event.currentTarget.value !== barber.name) void editCatalog("barbers", barber.id, { name: event.currentTarget.value }, event.currentTarget, barber.name);
            }} />
            <input key={barber.commissionPercent} aria-label="Komisi persen" type="number" min="0" max="100" defaultValue={barber.commissionPercent ?? 0} onBlur={(event) => {
              const commissionPercent = Math.min(100, Math.max(0, Number(event.currentTarget.value) || 0));
              if (commissionPercent !== (barber.commissionPercent ?? 0)) void editCatalog("barbers", barber.id, { commissionPercent }, event.currentTarget, String(barber.commissionPercent ?? 0));
            }} />
            <button onClick={() => void removeCatalog("barbers", barber.id)}>Hapus</button>
          </div>)}
          <div className="ed"><input placeholder="Kapster baru" value={newBarberName} onChange={(event) => setNewBarberName(event.target.value)} /><input type="number" min="0" max="100" placeholder="Komisi %" value={newBarberCommission} onChange={(event) => setNewBarberCommission(event.target.value)} /><span /></div>
          <button className="add" disabled={catalogMutation.isPending} onClick={() => void addBarber()}>Tambah kapster</button>
        </div>
      </main>}
      <div className={`toast ${toastText ? "show" : ""}`} role="status">{toastText}</div>
    </>
  );
}
