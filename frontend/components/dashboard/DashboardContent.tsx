import BestSellers from "./BestSellers";
import DashboardStats from "./DashboardStats";
import LowStockAlerts from "./LocStockAlerts";
import PaymentChart from "./PaymentChart";
import RecentOrders from "./RecentOrders";
import SalesChart from "./SalesChart";

export default function DashboardContent() {
    return (
        <div className="flex flex-col gap-6">

            {/* Dashboard Statistics */}

            <DashboardStats />

            {/* Sales Analytics and Payment Methods */}

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">

                <div className="min-w-0 xl:col-span-2 [&>section]:h-full">
                    <SalesChart />
                </div>

                <div className="min-w-0 xl:col-span-1 [&>section]:h-full">
                    <PaymentChart />
                </div>

            </div>

            {/* Recent Orders and Best Sellers */}

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">

                <div className="min-w-0 xl:col-span-2 [&>section]:h-full">
                    <RecentOrders />
                </div>

                <div className="min-w-0 xl:col-span-1 [&>section]:h-full">
                    <BestSellers />
                </div>

            </div>

            {/* Low Stock Alerts */}

            <LowStockAlerts />

        </div>
    );
}