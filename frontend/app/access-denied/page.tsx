import { UserButton } from "@clerk/nextjs";
import Link from "next/link";

export default function AccessDenied() {
    return (
        <main className="min-h-screen bg-stone-950 text-white flex items-center justify-center px-6">

            <div className="max-w-md w-full text-center space-y-6">

                <div className="flex justify-center">
                    <UserButton />
                </div>

                <h1 className="text-8xl font-bold text-orange-500">
                    403
                </h1>

                <h2 className="text-3xl font-semibold">
                    Access Denied
                </h2>

                <p className="text-stone-400 leading-relaxed">
                    You do not have permission to access this
                    page or outlet. Please contact your business
                    owner or administrator.
                </p>

                <Link className="block underline" href="/staff-code">Get a new staff code</Link>
                <Link
                    href="/"
                    className="inline-block rounded-lg bg-orange-500 px-6 py-3 font-semibold text-black transition-colors hover:bg-orange-400"
                >
                    Return to Home
                </Link>

            </div>

        </main>
    );
}