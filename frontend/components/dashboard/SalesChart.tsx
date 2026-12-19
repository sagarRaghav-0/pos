"use client";

import { useState } from "react";

import {
    Area,
    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

import { ChevronDown } from "lucide-react";

// Temporary sample data

const salesData = [
    { date: "19 Nov", revenue: 5200 },
    { date: "20 Nov", revenue: 6800 },
    { date: "21 Nov", revenue: 7900 },
    { date: "22 Nov", revenue: 9200 },
    { date: "23 Nov", revenue: 6100 },
    { date: "24 Nov", revenue: 7400 },
    { date: "25 Nov", revenue: 8300 },
    { date: "26 Nov", revenue: 7200 },
    { date: "27 Nov", revenue: 9600 },
    { date: "28 Nov", revenue: 11500 },
    { date: "29 Nov", revenue: 12800 },
    { date: "30 Nov", revenue: 8500 },
    { date: "1 Dec", revenue: 7600 },
    { date: "2 Dec", revenue: 8900 },
    { date: "3 Dec", revenue: 10200 },
    { date: "4 Dec", revenue: 9400 },
    { date: "5 Dec", revenue: 13500 },
    { date: "6 Dec", revenue: 14200 },
    { date: "7 Dec", revenue: 9800 },
    { date: "8 Dec", revenue: 8700 },
    { date: "9 Dec", revenue: 10800 },
    { date: "10 Dec", revenue: 11500 },
    { date: "11 Dec", revenue: 9200 },
    { date: "12 Dec", revenue: 8100 },
    { date: "13 Dec", revenue: 12500 },
    { date: "14 Dec", revenue: 9400 },
    { date: "15 Dec", revenue: 11800 },
    { date: "16 Dec", revenue: 9800 },
    { date: "17 Dec", revenue: 11067 },
    { date: "18 Dec", revenue: 12450 },
];

export default function SalesChart() {

    const [range, setRange] = useState("7");

    const filteredData = salesData.slice(-Number(range));

    const totalRevenue = filteredData.reduce(
        (total, item) => total + item.revenue,
        0
    );

    return (
        <section
            className="
                min-w-0
                rounded-card
                border border-border
                bg-white
                p-5
                shadow-card
                sm:p-6
            "
        >

            {/* Chart Header */}

            <div className="flex flex-wrap items-center justify-between gap-4">

                <div>

                    <h2 className="font-anton text-2xl text-charcoal">
                        Sales Analytics
                    </h2>

                    <p className="mt-1 text-sm font-semibold text-muted">
                        Revenue overview
                    </p>

                </div>

                {/* Date Filter */}

                <div className="relative">

                    <select
                        aria-label="Sales period"
                        value={range}
                        onChange={(e) => setRange(e.target.value)}
                        className="
                            appearance-none
                            rounded-button
                            border border-border
                            bg-cream
                            py-2 pl-4 pr-10
                            font-nunito
                            text-sm font-bold
                            text-charcoal
                            transition-colors
                            hover:border-tomato
                        "
                    >

                        <option value="7">
                            Last 7 Days
                        </option>

                        <option value="30">
                            Last 30 Days
                        </option>

                    </select>

                    <ChevronDown
                        size={16}
                        className="
                            pointer-events-none
                            absolute right-3 top-1/2
                            -translate-y-1/2
                            text-charcoal
                        "
                    />

                </div>

            </div>

            {/* Total Revenue */}

            <div className="mt-6">

                <p className="font-outfit text-3xl text-charcoal">
                    ₹{totalRevenue.toLocaleString("en-IN")}
                </p>

                <p className="mt-1 text-xs font-semibold text-muted">
                    Total revenue for selected period
                </p>

            </div>

            {/* Area Chart */}

            <div className="mt-6 h-64 w-full sm:h-72">

                <ResponsiveContainer width="100%" height="100%">

                    <AreaChart
                        data={filteredData}
                        margin={{
                            top: 10,
                            right: 12,
                            left: 0,
                            bottom: 0,
                        }}
                    >

                        {/* Gradient */}

                        <defs>

                            <linearGradient
                                id="salesGradient"
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                            >

                                <stop
                                    offset="0%"
                                    stopColor="#D62828"
                                    stopOpacity={0.25}
                                />

                                <stop
                                    offset="100%"
                                    stopColor="#D62828"
                                    stopOpacity={0}
                                />

                            </linearGradient>

                        </defs>

                        {/* Horizontal Grid Lines */}

                        <CartesianGrid
                            strokeDasharray="4 4"
                            vertical={false}
                            stroke="#E8E1D8"
                        />

                        {/* X Axis */}

                        <XAxis
                            dataKey="date"
                            axisLine={false}
                            tickLine={false}
                            tickMargin={12}
                            minTickGap={20}
                            tick={{
                                fill: "#6B6B6B",
                                fontSize: 12,
                            }}
                        />

                        {/* Y Axis */}

                        <YAxis
                            axisLine={false}
                            tickLine={false}
                            width={55}
                            tick={{
                                fill: "#6B6B6B",
                                fontSize: 12,
                            }}
                            tickFormatter={(value) =>
                                value === 0
                                    ? "₹0"
                                    : `₹${value / 1000}k`
                            }
                        />

                        {/* Interactive Tooltip */}

                        <Tooltip
                            formatter={(value) => [
                                `₹${Number(value).toLocaleString("en-IN")}`,
                                "Revenue",
                            ]}
                            contentStyle={{
                                backgroundColor: "#242424",
                                border: "none",
                                borderRadius: "12px",
                                color: "#FFFFFF",
                                padding: "12px 16px",
                            }}
                            labelStyle={{
                                color: "#FFFFFF",
                                marginBottom: "6px",
                            }}
                            itemStyle={{
                                color: "#FFB703",
                            }}
                            cursor={{
                                stroke: "#D62828",
                                strokeDasharray: "4 4",
                            }}
                        />

                        {/* Revenue Area */}

                        <Area
                            type="monotone"
                            dataKey="revenue"
                            stroke="#D62828"
                            strokeWidth={3}
                            fill="url(#salesGradient)"
                            dot={false}
                            activeDot={{
                                r: 6,
                                fill: "#D62828",
                                stroke: "#FFFFFF",
                                strokeWidth: 3,
                            }}
                            animationDuration={800}
                        />

                    </AreaChart>

                </ResponsiveContainer>

            </div>

        </section>
    );
}