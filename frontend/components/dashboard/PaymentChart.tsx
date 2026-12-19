"use client";

import {
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
} from "recharts";

// Temporary sample data

const paymentData = [
    {
        name: "UPI",
        value: 6225,
        fill: "#D62828",
    },
    {
        name: "Cash",
        value: 3735,
        fill: "#386641",
    },
    {
        name: "Card",
        value: 2490,
        fill: "#FFB703",
    },
];

export default function PaymentChart() {

    const totalAmount = paymentData.reduce(
        (total, item) => total + item.value,
        0
    );

    return (
        <section
            className="
                flex min-w-0 flex-col
                rounded-card
                border border-border
                bg-white
                p-5
                shadow-card
                sm:p-6
            "
        >

            {/* Chart Header */}

            <div>

                <h2 className="font-anton text-2xl text-charcoal">
                    Payment Methods
                </h2>

                <p className="mt-1 text-sm font-semibold text-muted">
                    Today&apos;s payment distribution
                </p>

            </div>

            {/* Donut Chart */}

            <div className="relative mt-4 h-64 w-full">

                {totalAmount > 0 ? (

                    <>
                        <ResponsiveContainer
                            width="100%"
                            height="100%"
                        >

                            <PieChart>

                                <Pie
                                    data={paymentData}
                                    dataKey="value"
                                    nameKey="name"
                                    cx="50%"
                                    cy="50%"
                                    innerRadius="68%"
                                    outerRadius="90%"
                                    paddingAngle={4}
                                    cornerRadius={6}
                                    stroke="none"
                                    animationDuration={800}
                                />

                                <Tooltip
                                    formatter={(value, name) => [
                                        `₹${Number(value).toLocaleString("en-IN")}`,
                                        String(name),
                                    ]}
                                    contentStyle={{
                                        backgroundColor: "#242424",
                                        border: "none",
                                        borderRadius: "12px",
                                        padding: "12px 16px",
                                    }}
                                    itemStyle={{
                                        color: "#FFFFFF",
                                    }}
                                    wrapperStyle={{
                                        zIndex: 10,
                                    }}
                                />

                            </PieChart>

                        </ResponsiveContainer>

                        {/* Center Amount */}

                        <div
                            className="
                                pointer-events-none
                                absolute inset-0
                                flex flex-col
                                items-center justify-center
                            "
                        >

                            <p className="text-xs font-bold uppercase tracking-wider text-muted">
                                Total
                            </p>

                            <p className="mt-1 font-outfit text-2xl text-charcoal">
                                ₹{totalAmount.toLocaleString("en-IN")}
                            </p>

                        </div>

                    </>

                ) : (

                    <div className="flex h-full items-center justify-center">

                        <p className="text-sm text-muted">
                            No payments received today.
                        </p>

                    </div>

                )}

            </div>

            {/* Payment Methods List */}

            <div className="mt-auto space-y-4 pt-4">

                {paymentData.map((item) => {

                    const percentage =
                        totalAmount > 0
                            ? (item.value / totalAmount) * 100
                            : 0;

                    return (

                        <div
                            key={item.name}
                            className="flex items-center justify-between gap-3"
                        >

                            {/* Payment Name */}

                            <div className="flex items-center gap-3">

                                <span
                                    className="h-3 w-3 shrink-0 rounded-full"
                                    style={{
                                        backgroundColor: item.fill,
                                    }}
                                />

                                <p className="text-sm font-bold text-charcoal">
                                    {item.name}
                                </p>

                            </div>

                            {/* Amount and Percentage */}

                            <div className="flex items-center gap-4">

                                <p className="font-outfit text-sm text-charcoal tabular-nums">
                                    ₹{item.value.toLocaleString("en-IN")}
                                </p>

                                <span
                                    className="
                                        w-16
                                        rounded-full
                                        bg-cream
                                        px-2 py-1
                                        text-center
                                        text-xs font-bold
                                        text-muted
                                    "
                                >
                                    {percentage.toFixed(1)}%
                                </span>

                            </div>

                        </div>
                    );
                })}

            </div>

        </section>
    );
}