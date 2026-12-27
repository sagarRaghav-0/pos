"use client";

import { useState, type ReactNode } from "react";

import Header from "./Header";
import Sidebar from "./Sidebar";

import type { Area } from "@/app/routing";

type AppShellProps = {
    children: ReactNode;
    title: string;
    business: string;
    outlet: string;
    outletId: string;
    city: string;
    role: string;
    area: Area;
};

export default function AppShell({
    children,
    title,
    business,
    outlet,
    outletId,
    city,
    role,
    area,
}: AppShellProps) {

    const [isOpen, setIsOpen] = useState(false);

    return (
        <div className="min-h-dvh bg-cream text-charcoal">

            {/* Sidebar */}

            <Sidebar
                business={business}
                outlet={outlet}
                outletId={outletId}
                city={city}
                role={role}
                isOpen={isOpen}
                onClose={() => setIsOpen(false)}
            />

            {/* Main Application Area */}

            <div className="flex min-h-dvh flex-col lg:ml-64">

                {/* Header */}

                <Header
                    outletName={outlet}
                    title={title}
                    outletId={outletId}
                    role={role}
                    area={area}
                    onMenuClick={() => setIsOpen(true)}
                />

                {/* Dynamic Page Content */}

                <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">

                    {children}

                </main>

            </div>

        </div>
    );
}