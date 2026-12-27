"use client";
import Attendance from "../dashboard/Attendance";

import { Menu, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import {
    areaPath,
    canAccess,
    type Area,
} from "@/app/routing";

type HeaderProps = {
    title: string;
    outletId: string;
    outletName: string;
    role: string;
    area: Area;
    onMenuClick: () => void;
};

export default function Header({
    title,
    outletId,
    outletName,
    role,
    area,
    onMenuClick,
}: HeaderProps) {

    const [date, setDate] = useState<Date | null>(null);

    // Update date every minute

    useEffect(() => {
        const updateDate = () => {
            setDate(new Date());
        };

        updateDate();

        const interval = setInterval(updateDate, 60000);

        return () => {
            clearInterval(interval);
        };
    }, []);

    // Desktop date format

    const fullDate = date?.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Kolkata",
    });

    // Mobile date format

    const shortDate = date?.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
    });

    // Check POS permissions

    const canCreateOrder = canAccess(role, "pos");

    // Control New Order button visibility

    const showNewOrder =
        canCreateOrder &&
        area !== "pos";

    return (
        <header
            className="
                sticky top-0 z-30
                flex items-center justify-between
                gap-4
                border-b border-border
                bg-cream
                px-4 py-5
                sm:px-6
                lg:px-8
            "
        >

            {/* Left Section */}

            <div className="flex min-w-0 items-center gap-4">

                {/* Mobile Menu Button */}

                <button
                    type="button"
                    onClick={onMenuClick}
                    aria-label="Open sidebar"
                    className="
                        flex h-10 w-10 shrink-0
                        cursor-pointer
                        items-center justify-center
                        rounded-button
                        bg-white
                        text-charcoal
                        shadow-card
                        transition-colors duration-200
                        hover:bg-cream-dark
                        lg:hidden
                    "
                >
                    <Menu size={22} />
                </button>

                {/* Page Title and Date */}

                <div className="min-w-0">

                    <h1
                        className="
                            truncate
                            font-anton
                            text-2xl
                            uppercase
                            tracking-wide
                            text-charcoal
                            sm:text-3xl
                            lg:text-4xl
                        "
                    >
                        {title}
                    </h1>

                    {/* Desktop Date */}

                    <p
                        className="
                            mt-1 hidden
                            font-nunito
                            text-sm font-semibold
                            text-muted
                            sm:block
                        "
                    >
                        {fullDate}
                    </p>

                    {/* Mobile Date */}

                    <p
                        className="
                            mt-1
                            font-nunito
                            text-xs font-semibold
                            text-muted
                            sm:hidden
                        "
                    >
                        {shortDate}
                    </p>

                </div>

            </div>

            {/* Right Section */}

            <div className="flex shrink-0 items-center gap-3">

                {(role==="KITCHEN"||role==="CASHIER") && <Attendance key={outletId} outletId={outletId} outletName={outletName} compact/>}
                {showNewOrder && (

                    <Link
                        href={areaPath("pos", outletId)}
                        className="
                            flex items-center justify-center
                            gap-2
                            rounded-button
                            bg-tomato
                            px-3 py-3
                            font-outfit
                            text-sm font-bold
                            text-white
                            shadow-button
                            transition-all duration-200
                            hover:bg-tomato-dark
                            active:scale-95
                            sm:px-5
                        "
                    >

                        <Plus size={19} strokeWidth={2.5} />

                        <span className="hidden sm:inline">
                            New Order
                        </span>

                        <span className="sm:hidden">
                            Order
                        </span>

                    </Link>

                )}

            </div>

        </header>
    );
}