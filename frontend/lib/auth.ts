import { apiUrl } from "./api";
export { API_URL, API_BASE, API_CONFIGURED, apiUrl } from "./api";

export interface AuthUser {
  id: string; name: string; phone: string; email: string | null;
  role: "customer" | "admin"; phoneVerified: boolean;
  addressLabel: string | null; addressName: string | null; addressPhone: string | null;
  addressZone: "dhaka" | "outside" | null; address: string | null;
}

export class ApiError extends Error {
  code?: string; phone?: string;
  constructor(message: string, extra?: { code?: string; phone?: string }) {
    super(message); this.code = extra?.code; this.phone = extra?.phone;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...init, credentials: "include",
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string; phone?: string } & T;
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Try again.", { code: data.code, phone: data.phone });
  return data;
}

const post = <T,>(path: string, body: unknown) => call<T>(path, { method: "POST", body: JSON.stringify(body) });

export const authApi = {
  register: (b: { name: string; phone: string; email: string; password: string }) =>
    post<{ ok: true; phone: string }>("/api/auth/register", b),
  verifyOtp: (phone: string, code: string) => post<{ user: AuthUser }>("/api/auth/otp/verify", { phone, code }),
  resendOtp: (phone: string) => post<{ ok: true }>("/api/auth/otp/resend", { phone }),
  login: (identifier: string, password: string) => post<{ user: AuthUser }>("/api/auth/login", { identifier, password }),
  forgot: (phone: string) => post<{ ok: true }>("/api/auth/forgot", { phone }),
  reset: (phone: string, code: string, password: string) =>
    post<{ user: AuthUser }>("/api/auth/reset", { phone, code, password }),
  me: () => call<{ user: AuthUser }>("/api/auth/me"),
  logout: () => post<{ ok: true }>("/api/auth/logout", {}),
  updateProfile: (b: Record<string, string | null>) =>
    call<{ user: AuthUser }>("/api/auth/profile", { method: "PATCH", body: JSON.stringify(b) }),
  myOrders: () => call<{ orders: unknown[] }>("/api/auth/my-orders"),
  changePassword: (currentPassword: string, newPassword: string) =>
    post<{ ok: true }>("/api/auth/change-password", { currentPassword, newPassword }),
};

export function cacheUser(u: AuthUser) {
  try {
    localStorage.setItem("fabriklo-user", JSON.stringify({ name: u.name, id: u.email ?? u.phone }));
    localStorage.setItem("fabriklo_profile_v1", JSON.stringify({ name: u.name, email: u.email ?? "", phone: u.phone }));
    if (u.address) localStorage.setItem("fabriklo_address_v1", JSON.stringify({
      label: u.addressLabel ?? "Home", name: u.addressName ?? u.name,
      phone: u.addressPhone ?? u.phone, zone: u.addressZone ?? "dhaka", address: u.address }));
    window.dispatchEvent(new Event("fabriklo-store"));
  } catch { /* ignore */ }
}
export function clearCachedUser() {
  try { localStorage.removeItem("fabriklo-user"); sessionStorage.removeItem("fabriklo-user"); } catch { /* ignore */ }
}
