"use client";

import { useAuth, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import DashboardContent from "@/components/dashboard/DashboardContent";
import AppShell from "@/components/layout/AppShell";

import {
    ArrowRight,
    LoaderCircle,
    Store,
} from "lucide-react";

import MenuContent from "@/components/menu/MenuContent";
import {
    canAccess,
    destination,
    landing,
    type Access,
    type Area,
    type LocationAccess,
} from "./routing";

// Entry component props

type EntryProps = {
    choose?: boolean;
    area?: Area;
};

// Authorized outlet details

type OutletDetails = LocationAccess & {
    city: string;
};

// Page titles

const titles: Record<Area, string> = {
    dashboard: "Dashboard",
    pos: "Billing",
    kitchen: "Kitchen",
    menu: "Menu Management",
};

// Loading component

function Loading() {
    return (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-cream">

            <LoaderCircle
                size={36}
                className="animate-spin text-tomato"
            />

            <p className="font-nunito font-semibold text-muted">
                Loading workspace...
            </p>

        </div>
    );
}

// Entry component

export default function Entry(props: EntryProps) {
    return (
        <Suspense fallback={<Loading />}>
            <Session {...props} />
        </Suspense>
    );
}

// Authentication and URL information

function Session(props: EntryProps) {
    const { isLoaded, userId } = useAuth();

    const searchParams = useSearchParams();

    const outletId = searchParams.get("outlet") ?? "";

    if (!isLoaded) {
        return <Loading />;
    }

    if (!userId) {
        return <p>Please sign in.</p>;
    }

    return (
        <Workspace
            key={`${userId}-${outletId}-${props.area}-${props.choose}`}
            {...props}
            outletId={outletId}
        />
    );
}

// Main workspace

function Workspace({
    choose,
    area,
    outletId,
}: EntryProps & { outletId: string }) {

    const { getToken } = useAuth();

    const router = useRouter();

    const [options, setOptions] = useState<LocationAccess[]>([]);

    const [current, setCurrent] =
        useState<OutletDetails | null>(null);

    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();

        const { signal } = controller;

        async function load() {
            try {
                // Get Clerk authentication token

                const token = await getToken();

                if (signal.aborted) return;

                if (!token) {
                    throw new Error("Please sign in again.");
                }

                // Get backend API URL

                const base = process.env.NEXT_PUBLIC_API_URL;

                if (!base) {
                    throw new Error("API URL is missing.");
                }

                // Validate outlet ID

                if (
                    area &&
                    outletId &&
                    !/^[a-f0-9]{24}$/i.test(outletId)
                ) {
                    router.replace("/access-denied");
                    return;
                }

                // Generate API path

                const path =
                    area && outletId
                        ? `/outlets/${outletId}/${area}`
                        : "";

                // Fetch access information

                const res = await fetch(
                    `${base}/api/onboarding${path}`,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`,
                        },
                        cache: "no-store",
                        signal,
                    }
                );

                if (signal.aborted) return;

                // Handle unauthorized page access

                if (res.status === 403) {
                    router.replace("/access-denied");
                    return;
                }

                // Handle other API errors

                if (!res.ok) {
                    throw new Error(
                        `Access check failed: ${res.status}`
                    );
                }

                const data = await res.json();

                if (signal.aborted) return;

                // Handle individual workspace access

                if (path && area) {
                    const details: OutletDetails = data;

                    // Verify frontend page permissions

                    if (
                        details.outletId !== outletId ||
                        !canAccess(details.role, area)
                    ) {
                        router.replace("/access-denied");
                        return;
                    }

                    setCurrent(details);

                    return;
                }

                // Handle initial login and outlet selection

                const access: Access = data;

                const next = landing(access);

                if (choose && next === "/select-outlet") {
                    setOptions(access.locations);
                } else {
                    router.replace(next);
                }

            } catch (error) {
                if (signal.aborted) return;

                setError(
                    error instanceof Error
                        ? error.message
                        : "Something went wrong."
                );
            }
        }

        load();

        // Cancel pending requests when component unmounts

        return () => {
            controller.abort();
        };

    }, [area, choose, outletId, getToken, router]);

    // Error screen

    if (error) {
        return (
            <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-cream px-5 text-center">

                <h1 className="font-anton text-3xl text-charcoal">
                    Something went wrong
                </h1>

                <p className="text-muted">
                    {error}
                </p>

                <button
                    onClick={() => window.location.reload()}
                    className="cursor-pointer rounded-button bg-tomato px-6 py-3 text-white transition-colors hover:bg-tomato-dark"
                >
                    Try Again
                </button>

            </div>
        );
    }

    // Outlet selection screen

    if (options.length > 0) {
        return (
            <main className="min-h-dvh bg-cream px-6 py-12">

                <section className="mx-auto max-w-2xl">

                    <div className="mb-10 flex items-center justify-between">

                        <h1 className="font-anton text-3xl text-charcoal">
                            Select Your Outlet
                        </h1>

                        <UserButton />

                    </div>

                    <div className="space-y-4">

                        {options.map((item) => (
                            <Link
                                key={item.outletId}
                                href={destination(item)}
                                className="
                                    flex items-center justify-between
                                    rounded-card
                                    border border-border
                                    bg-white
                                    p-5
                                    shadow-card
                                    transition-all duration-200
                                    hover:border-tomato
                                "
                            >

                                <div className="flex items-center gap-4">

                                    <div className="rounded-button bg-tomato-light p-3">

                                        <Store
                                            size={24}
                                            className="text-tomato"
                                        />

                                    </div>

                                    <div>

                                        <p className="text-lg font-bold text-charcoal">
                                            {item.business}
                                        </p>

                                        <p className="text-sm text-muted">
                                            {item.outlet}
                                        </p>

                                        <p className="mt-1 text-xs font-bold text-basil">
                                            {item.role}
                                        </p>

                                    </div>

                                </div>

                                <ArrowRight
                                    size={20}
                                    className="text-tomato"
                                />

                            </Link>
                        ))}

                    </div>

                </section>

            </main>
        );
    }

    // Authorized application layout

    if (current && area) {
        return (
            <AppShell
                title={titles[area]}
                business={current.business}
                outlet={current.outlet}
                outletId={current.outletId}
                city={current.city}
                role={current.role}
                area={area}
            >

                {/* Dashboard Content */}

                {area === "dashboard" && (
                    <DashboardContent />
                )}

                {/* POS Content */}

                {area === "pos" && (

                    <section className="rounded-card border border-border bg-white p-6 shadow-card">

                        <h2 className="mb-3 font-anton text-2xl text-charcoal">
                            Point of Sale
                        </h2>

                        <p className="text-muted">
                            Billing interface coming soon.
                        </p>

                    </section>

                )}

                {/* Kitchen Content */}

                {area === "kitchen" && (

                    <section className="rounded-card border border-border bg-white p-6 shadow-card">

                        <h2 className="mb-3 font-anton text-2xl text-charcoal">
                            Kitchen Orders
                        </h2>

                        <p className="text-muted">
                            Kitchen display coming soon.
                        </p>

                    </section>

                )}

                {/* Menu Management Content */}

                {area === "menu" && (
                    <MenuContent
                        outletId={current.outletId}
                        outletName={[current.outlet, current.city]
                            .map(part => part?.trim())
                            .filter(Boolean)
                            .join(" • ")}
                    />
                )}

            </AppShell>
        );
    }

    // Default loading screen

    return <Loading />;
}
