"use client";

/* eslint-disable react-hooks/set-state-in-effect, react-hooks/purity */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { apiRequest as request, ApiError } from "@/lib/api";

type Service = {
  id: string;
  name: string;
  price: number;
  durationMin: number;
  active?: boolean;
};
type Barber = { id: string; name: string };
type Slot = { startsAt: string; endsAt: string };
type Booking = {
  id: string;
  status: "CONFIRMED" | "DONE" | "CANCELLED" | "NO_SHOW";
  startsAt: string;
  barber: Barber;
  service: Service;
};
type AuthUser = { id: string; name: string; email: string; role: string };
type Tab = "book" | "mine";
type Day = { key: string; top: string; num: number };
type PendingBooking = {
  serviceId: string;
  barberId: string;
  date: string;
  slot: Slot;
};

const CFG = {
  shop: process.env.NEXT_PUBLIC_SHOP_NAME || "Teras Cut",
  tz: Number(process.env.NEXT_PUBLIC_SHOP_TZ_OFFSET_MIN || 420),
  days: 7,
};
const AUTH_KEY = "bk.auth";
const PENDING_KEY = "bk.pending";
const STATUS: Record<string, string> = {
  CONFIRMED: "Terjadwal",
  DONE: "Selesai",
  CANCELLED: "Dibatalkan",
  NO_SHOW: "Tidak datang",
};

const rp = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");
const pad = (n: number) => String(n).padStart(2, "0");
const shift = (iso: string) => new Date(Date.parse(iso) + CFG.tz * 60000);
const fTime = (iso: string) => {
  const d = shift(iso);
  return `${pad(d.getUTCHours())}.${pad(d.getUTCMinutes())}`;
};
const fDate = (iso: string) =>
  shift(iso).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

const apiRequest = <T,>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  token: string | null,
  body?: unknown,
) =>
  request<T>(method, path, token, body, {
    network: "Tidak bisa terhubung ke server. Coba lagi sebentar lagi.",
    forbidden: "Akun ini bukan akun pelanggan. Masuk dengan akun pelanggan.",
  });

export default function BookingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const resumed = useRef(false);
  const [tab, setTab] = useState<Tab>("book");
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [selectedBarber, setSelectedBarber] = useState<Barber | null>(null);
  const [days, setDays] = useState<Day[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pendingBooking, setPendingBooking] = useState<PendingBooking | null>(
    null,
  );
  const [error, setError] = useState("");
  const [toastText, setToastText] = useState("");

  const servicesQuery = useQuery({
    queryKey: ["services"],
    queryFn: () => apiRequest<Service[]>("GET", "/services", null),
  });
  const barbersQuery = useQuery({
    queryKey: ["barbers", "public"],
    queryFn: () => apiRequest<Barber[]>("GET", "/barbers", null),
  });
  const slotsQuery = useQuery({
    queryKey: [
      "availability",
      selectedService?.id,
      selectedBarber?.id,
      selectedDate,
    ],
    queryFn: () => {
      if (!selectedBarber || !selectedService || !selectedDate)
        throw new Error("Pilih layanan, kapster, dan tanggal.");
      return apiRequest<Slot[]>(
        "GET",
        `/bookings/availability?${new URLSearchParams({ barberId: selectedBarber.id, serviceId: selectedService.id, date: selectedDate })}`,
        null,
      );
    },
    enabled: !!selectedService && !!selectedBarber && !!selectedDate,
  });
  const mineQuery = useQuery({
    queryKey: ["bookings", "mine", user?.id],
    queryFn: () => apiRequest<Booking[]>("GET", "/bookings/mine", token),
    enabled: !!token && !!user && tab === "mine",
  });
  const bookingMutation = useMutation({
    mutationFn: ({
      accessToken,
      serviceId,
      barberId,
      startsAt,
    }: {
      accessToken: string;
      serviceId: string;
      barberId: string;
      startsAt: string;
    }) =>
      apiRequest("POST", "/bookings", accessToken, {
        serviceId,
        barberId,
        startsAt,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["bookings", "mine"] }),
        queryClient.invalidateQueries({ queryKey: ["availability"] }),
      ]);
    },
  });
  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest("PATCH", `/bookings/${id}/cancel`, token),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["bookings", "mine"] }),
        queryClient.invalidateQueries({ queryKey: ["availability"] }),
      ]);
    },
  });
  const services = servicesQuery.data ?? [];
  const barbers = barbersQuery.data ?? [];
  const slots = slotsQuery.data;
  const mine = mineQuery.data;

  const toast = (message: string) => {
    setToastText(message);
    window.setTimeout(() => setToastText(""), 2500);
  };

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(AUTH_KEY) || "null") as {
        token: string;
        user: AuthUser;
      } | null;
      if (saved?.token) {
        setToken(saved.token);
        setUser(saved.user);
      }
    } catch {
      setError("Tidak dapat membaca sesi pelanggan. Silakan masuk kembali.");
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "mine") setTab("mine");
    if (params.get("resume") === "1") {
      try {
        const pending = JSON.parse(
          sessionStorage.getItem(PENDING_KEY) || "null",
        ) as PendingBooking | null;
        if (
          pending?.serviceId &&
          pending.barberId &&
          pending.date &&
          pending.slot?.startsAt
        )
          setPendingBooking(pending);
        else
          setError("Pilihan booking tidak ditemukan. Silakan pilih kembali.");
      } catch {
        setError(
          "Tidak dapat memulihkan pilihan booking. Silakan pilih kembali.",
        );
      }
    }

    const now = new Date(Date.now() + CFG.tz * 60000);
    setDays(
      [...Array(CFG.days)].map((_, index) => {
        const d = new Date(now.getTime() + index * 864e5);
        return {
          key: d.toISOString().slice(0, 10),
          top:
            index === 0
              ? "Hari ini"
              : d.toLocaleDateString("id-ID", {
                  weekday: "short",
                  timeZone: "UTC",
                }),
          num: d.getUTCDate(),
        };
      }),
    );
  }, []);

  useEffect(() => {
    if (!pendingBooking || !servicesQuery.isSuccess || !barbersQuery.isSuccess)
      return;
    const service = servicesQuery.data.find(
      (item) => item.id === pendingBooking.serviceId,
    );
    const barber = barbersQuery.data.find(
      (item) => item.id === pendingBooking.barberId,
    );
    if (!service || !barber) {
      setError(
        "Layanan atau kapster tidak lagi tersedia. Silakan pilih kembali.",
      );
      setPendingBooking(null);
      try {
        sessionStorage.removeItem(PENDING_KEY);
      } catch {
        setError("Tidak dapat menghapus pilihan booking tersimpan.");
      }
      return;
    }
    setSelectedService(service);
    setSelectedBarber(barber);
    setSelectedDate(pendingBooking.date);
    setSelectedSlot(pendingBooking.slot);
  }, [
    pendingBooking,
    servicesQuery.data,
    servicesQuery.isSuccess,
    barbersQuery.data,
    barbersQuery.isSuccess,
  ]);

  const logout = () => {
    try {
      localStorage.removeItem(AUTH_KEY);
      setToken(null);
      setUser(null);
      queryClient.removeQueries({ queryKey: ["bookings", "mine"] });
    } catch {
      setError("Tidak dapat menghapus sesi. Coba lagi.");
    }
  };

  const submit = async () => {
    if (!token) {
      if (!selectedService || !selectedBarber || !selectedDate || !selectedSlot)
        return;
      try {
        sessionStorage.setItem(
          PENDING_KEY,
          JSON.stringify({
            serviceId: selectedService.id,
            barberId: selectedBarber.id,
            date: selectedDate,
            slot: selectedSlot,
          }),
        );
        router.push("/login?audience=customer&next=resume");
      } catch {
        setError("Tidak dapat menyimpan pilihan booking. Coba lagi.");
      }
      return;
    }
    if (
      !selectedService ||
      !selectedBarber ||
      !selectedSlot ||
      bookingMutation.isPending
    )
      return;
    if (
      slotsQuery.isFetching ||
      slotsQuery.isError ||
      !slots?.some((slot) => slot.startsAt === selectedSlot.startsAt)
    ) {
      setError("Jam yang dipilih belum tersedia. Silakan pilih kembali.");
      return;
    }
    setError("");
    try {
      await bookingMutation.mutateAsync({
        accessToken: token,
        barberId: selectedBarber.id,
        serviceId: selectedService.id,
        startsAt: selectedSlot.startsAt,
      });
      toast("Booking berhasil");
      setSelectedService(null);
      setSelectedBarber(null);
      setSelectedDate("");
      setSelectedSlot(null);
      setTab("mine");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan");
      if (e instanceof ApiError && e.status === 409) {
        setSelectedSlot(null);
        await queryClient.invalidateQueries({ queryKey: ["availability"] });
      }
    }
  };

  useEffect(() => {
    if (
      !pendingBooking ||
      resumed.current ||
      !token ||
      !selectedService ||
      !selectedBarber ||
      !selectedSlot ||
      selectedService.id !== pendingBooking.serviceId ||
      selectedBarber.id !== pendingBooking.barberId ||
      selectedDate !== pendingBooking.date ||
      slotsQuery.isFetching ||
      !slotsQuery.isSuccess
    )
      return;
    resumed.current = true;
    try {
      sessionStorage.removeItem(PENDING_KEY);
    } catch {
      setError("Tidak dapat menghapus pilihan booking tersimpan. Coba lagi.");
      setPendingBooking(null);
      return;
    }
    setPendingBooking(null);
    window.history.replaceState(null, "", "/booking");
    if (!slots?.some((slot) => slot.startsAt === selectedSlot.startsAt)) {
      setSelectedSlot(null);
      setError("Jam yang dipilih tidak lagi tersedia. Silakan pilih kembali.");
      return;
    }
    void submit();
    // The restored booking is submitted only once after its slots have loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pendingBooking,
    token,
    selectedService,
    selectedBarber,
    selectedDate,
    selectedSlot,
    slots,
    slotsQuery.isFetching,
    slotsQuery.isSuccess,
  ]);

  const cancelBooking = async (id: string) => {
    if (!token) return;
    try {
      await cancelMutation.mutateAsync(id);
      toast("Booking dibatalkan");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Terjadi kesalahan");
    }
  };

  const ready =
    tab === "book" &&
    selectedService &&
    selectedBarber &&
    selectedSlot &&
    !slotsQuery.isFetching &&
    !slotsQuery.isError &&
    slots?.some((slot) => slot.startsAt === selectedSlot.startsAt);

  return (
    <div className="wrap">
      <header className="booking-header">
        <h1>{CFG.shop}</h1>
        <button
          onClick={() =>
            user
              ? logout()
              : router.push("/login?audience=customer&next=booking")
          }
        >
          {user ? `${user.name.split(" ")[0]} · Keluar` : "Masuk"}
        </button>
      </header>
      <div className="pole" />
      <div className="tabs">
        <button
          className={tab === "book" ? "on" : ""}
          onClick={() => {
            setTab("book");
            setError("");
          }}
        >
          Pesan
        </button>
        <button
          className={tab === "mine" ? "on" : ""}
          onClick={() => {
            setTab("mine");
            setError("");
          }}
        >
          Booking saya
        </button>
      </div>

      {tab === "book" ? (
        <main>
          <h2>
            <b>1</b>Pilih layanan
          </h2>
          <div className="grid">
            {services.map((service) => (
              <button
                key={service.id}
                className={`opt ${selectedService?.id === service.id ? "on" : ""}`}
                onClick={() => {
                  setSelectedService(service);
                  setSelectedSlot(null);
                  setError("");
                }}
              >
                <b>{service.name}</b>
                <span>
                  {rp(service.price)} · {service.durationMin} menit
                </span>
              </button>
            ))}
            {!services.length && (
              <p className="mute">
                {servicesQuery.isPending
                  ? "Memuat layanan…"
                  : servicesQuery.isError
                    ? servicesQuery.error.message
                    : "Belum ada layanan."}
              </p>
            )}
          </div>

          <h2>
            <b>2</b>Pilih kapster
          </h2>
          <div className="row">
            {barbers.map((barber) => (
              <button
                key={barber.id}
                className={`chip ${selectedBarber?.id === barber.id ? "on" : ""}`}
                onClick={() => {
                  setSelectedBarber(barber);
                  setSelectedSlot(null);
                  setError("");
                }}
              >
                {barber.name}
              </button>
            ))}
            {!barbers.length && (
              <p className="mute">
                {barbersQuery.isPending
                  ? "Memuat kapster…"
                  : barbersQuery.isError
                    ? barbersQuery.error.message
                    : "Belum ada kapster."}
              </p>
            )}
          </div>

          <h2>
            <b>3</b>Pilih jadwal
          </h2>
          <div className="days">
            {days.map((day) => (
              <button
                key={day.key}
                className={`day ${selectedDate === day.key ? "on" : ""}`}
                onClick={() => {
                  setSelectedDate(day.key);
                  setSelectedSlot(null);
                  setError("");
                }}
              >
                <small>{day.top}</small>
                <b>{day.num}</b>
              </button>
            ))}
          </div>

          {!selectedService || !selectedBarber ? (
            <p className="mute">
              Pilih layanan dan kapster dulu untuk melihat jam kosong.
            </p>
          ) : !selectedDate ? (
            <p className="mute">Pilih tanggal.</p>
          ) : slotsQuery.isError ? (
            <p className="err">{slotsQuery.error.message}</p>
          ) : slotsQuery.isFetching || slotsQuery.isPending ? (
            <p className="mute">Mencari jam kosong…</p>
          ) : slots?.length ? (
            <div className="slots">
              {slots.map((slot) => (
                <button
                  key={slot.startsAt}
                  className={`slot ${selectedSlot?.startsAt === slot.startsAt ? "on" : ""}`}
                  onClick={() => {
                    setSelectedSlot(slot);
                    setError("");
                  }}
                >
                  {fTime(slot.startsAt)}
                </button>
              ))}
            </div>
          ) : (
            <p className="mute">
              Tidak ada jam kosong di tanggal ini. Coba tanggal lain atau
              kapster lain.
            </p>
          )}
        </main>
      ) : (
        <main>
          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
          {!token ? (
            <>
              <p className="mute">Masuk untuk melihat booking kamu.</p>
              <button
                className="go"
                onClick={() =>
                  router.push("/login?audience=customer&next=history")
                }
              >
                Masuk
              </button>
            </>
          ) : mineQuery.isError ? (
            <p className="err">{mineQuery.error.message}</p>
          ) : !mine ? (
            <p className="mute">Memuat…</p>
          ) : !mine.length ? (
            <p className="mute">
              Belum ada booking. Buka tab Pesan untuk membuat yang pertama.
            </p>
          ) : (
            mine.map((booking) => {
              const canCancel =
                booking.status === "CONFIRMED" &&
                Date.parse(booking.startsAt) - Date.now() >= 3600e3;
              return (
                <div className="card" key={booking.id}>
                  <div className="top">
                    <b>{booking.service.name}</b>
                    <span className={`tag ${booking.status}`}>
                      {STATUS[booking.status] || booking.status}
                    </span>
                  </div>
                  <div>
                    {fDate(booking.startsAt)}, {fTime(booking.startsAt)}
                  </div>
                  <div className="mute">
                    Kapster {booking.barber.name} · {rp(booking.service.price)}
                  </div>
                  {canCancel && (
                    <button
                      className="link"
                      disabled={cancelMutation.isPending}
                      onClick={(event) => {
                        const button = event.currentTarget;
                        if (!button.dataset.confirm) {
                          button.dataset.confirm = "true";
                          button.textContent = "Yakin batalkan?";
                          window.setTimeout(() => {
                            if (button.isConnected) {
                              delete button.dataset.confirm;
                              button.textContent = "Batalkan booking";
                            }
                          }, 3000);
                          return;
                        }
                        void cancelBooking(booking.id);
                      }}
                    >
                      Batalkan booking
                    </button>
                  )}
                </div>
              );
            })
          )}
        </main>
      )}

      {tab === "book" && (
        <div className="bar">
          <div>
            {error && <p className="err">{error}</p>}
            <p>
              {ready
                ? `${selectedService.name} · ${selectedBarber.name} · ${fDate(selectedSlot.startsAt)}, ${fTime(selectedSlot.startsAt)}`
                : "Pilih layanan, kapster, dan jam"}
            </p>
            <button
              className="go"
              disabled={!ready || bookingMutation.isPending}
              onClick={() => void submit()}
            >
              {bookingMutation.isPending
                ? "Memproses…"
                : ready
                  ? `Pesan · ${rp(selectedService.price)}`
                  : "Pesan"}
            </button>
          </div>
        </div>
      )}

      <div className={`toast ${toastText ? "show" : ""}`} role="status">
        {toastText}
      </div>
    </div>
  );
}
