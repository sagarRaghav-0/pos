"use client";
import Link from "next/link";

import { useAuth, UserButton } from "@clerk/nextjs";
import { useRouter } from "next/navigation";

import {
    useCallback,
    useEffect,
    useState,
    type FormEvent,
} from "react";

import { landing, type Access } from "../routing";

const fields = [
    ["businessName", "Business name", "Pizza Café"],
    ["outletName", "Outlet name", "Main branch"],
    ["address", "Street address", "Shop number and street"],
    ["city", "City", "City"],
    ["state", "State", "State"],
];

export default function Onboarding() {
    const { userId, isLoaded } = useAuth();

    if (!isLoaded) {
        return <p>Loading session...</p>;
    }

    if (!userId) {
        return <p>Please sign in.</p>;
    }

    return <Setup key={userId} />;
}

function Setup() {
    const router = useRouter();
    const { getToken } = useAuth();

    const [access, setAccess] = useState<Access | null>(null);
    const [error, setError] = useState("");
    const [ownerSetup,setOwnerSetup] = useState(false);
    const [saving, setSaving] = useState(false);

    const request = useCallback(
        async (
            body?: FormData,
            signal?: AbortSignal
        ): Promise<Access> => {

            const token = await getToken();

            if (!token) {
                throw new Error("Please sign in again.");
            }

            const url = process.env.NEXT_PUBLIC_API_URL;

            if (!url) {
                throw new Error("API URL is missing.");
            }

            const response = await fetch(
                `${url}/api/onboarding`,
                {
                    method: body ? "POST" : "GET",

                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                    },

                    body: body
                        ? JSON.stringify(Object.fromEntries(body))
                        : undefined,

                    cache: "no-store",

                    signal,
                }
            );

            if (!response.ok) {
                const data = await response.json().catch(() => null);

                throw new Error(
                    data?.message || `Request failed: ${response.status}`
                );
            }

            return response.json();
        },
        [getToken]
    );

    // Check existing business information
    useEffect(() => {
        const controller = new AbortController();

        async function checkAccess() {
            try {
                const data = await request(
                    undefined,
                    controller.signal
                );

                if (controller.signal.aborted) return;

                setAccess(data);
                setError("");

            } catch (err) {
                if (controller.signal.aborted) return;

                setError(
                    err instanceof Error
                        ? err.message
                        : "Something went wrong"
                );
            }
        }

        checkAccess();

        return () => {
            controller.abort();
        };

    }, [request]);

    // Automatically redirect existing users
    useEffect(() => {
        if (access && access.stage !== "new") {
            router.replace(landing(access));
        }
    }, [access, router]);

    // Handle form submission
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (saving) return;

        setSaving(true);
        setError("");

        try {
            const formData = new FormData(event.currentTarget);

            const data = await request(formData);

            setAccess(data);

        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Please try again."
            );

        } finally {
            setSaving(false);
        }
    }

    return (
        <main className="min-h-screen bg-stone-950 px-5 py-12 text-stone-100">

            <section className="mx-auto max-w-xl">

                <header className="mb-10 flex items-center justify-between border-b border-stone-800 pb-5">

                    <strong className="text-orange-400">
                        Pizza Café POS
                    </strong>

                    <UserButton />

                </header>

                {!access && !error && (
                    <p>Checking your outlets...</p>
                )}

                {access?.stage === "new" && !ownerSetup && (
                    <div className="grid gap-5">
                        <h1 className="text-3xl font-semibold">Welcome to Pizza Café</h1>
                        <Link className="rounded-xl bg-orange-400 p-5 text-stone-950" href="/staff-code">
                            <strong className="block text-xl">Join as employee →</strong>
                            Get a one-time code for your café owner.
                        </Link>
                        <button className="rounded-xl border p-5 text-left" onClick={()=>setOwnerSetup(true)}>
                            <strong className="block text-xl">Set up my café →</strong>
                            Create a new business and its first outlet.
                        </button>
                    </div>
                )}
                {access?.stage === "new" && ownerSetup && (
                    <form
                        onSubmit={submit}
                        className="grid gap-5 sm:grid-cols-2"
                    >

                        <Link className="col-span-full rounded-xl border p-4 text-center font-bold" href="/staff-code">Joining an existing café? Get your staff code →</Link>
                        <h1 className="col-span-full text-3xl font-semibold">
                            Set up your first café
                        </h1>

                        {fields.map(([key, label, hint]) => (
                            <label
                                key={key}
                                className={
                                    key === "address"
                                        ? "col-span-full"
                                        : ""
                                }
                            >
                                {label}

                                <input
                                    required
                                    name={key}
                                    maxLength={key === "address" ? 250 : 100}
                                    placeholder={hint}
                                    autoComplete="off"
                                    className="mt-2 block w-full rounded-lg border border-stone-700 bg-stone-900 p-3 focus:outline-orange-400"
                                />

                            </label>
                        ))}

                        <button
                            type="submit"
                            disabled={saving}
                            className="col-span-full cursor-pointer rounded-lg bg-orange-400 p-3 font-semibold text-stone-950 disabled:opacity-60"
                        >
                            {saving
                                ? "Saving..."
                                : "Create café and outlet"}
                        </button>

                    </form>
                )}

                {access && access.stage !== "new" && (
                    <p>Opening your workspace...</p>
                )}

                {error && (
                    <p role="alert" className="mt-5 text-red-300">
                        {error}
                    </p>
                )}

            </section>

        </main>
    );
}