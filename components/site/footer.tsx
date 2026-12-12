import Image from "next/image";
import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-[#f6ebd9]/15 bg-[#451b2b] text-[#f6ebd9]">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-serif text-xl font-bold tracking-tight"
          >
            <Image
              src="/logo-mark.png"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-[#f6ebd9]/20"
            />
            <span>MileStack.dev</span>
          </Link>
          <p className="mt-3 max-w-sm text-sm leading-6 text-[#f6ebd9]/75">
            Milestone-based project escrow: clients commit funds, freelancers deliver
            verifiable work, and approved milestones move forward for release.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-[#f6ebd9]/60">
            Explore
          </h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li><Link href="/#about" className="hover:underline">About Us</Link></li>
            <li><Link href="/#how-it-works" className="hover:underline">How it works</Link></li>
            <li><Link href="/dashboard/client?intent=create" className="hover:underline">Post a project</Link></li>
            <li><Link href="/dashboard/freelancer?intent=join" className="hover:underline">Join as a freelancer</Link></li>
            <li><Link href="/auth/login" className="hover:underline">Log in</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-[#f6ebd9]/60">
            Escrow &amp; test payments
          </h2>
          <p className="mt-4 text-sm leading-6 text-[#f6ebd9]/75">
            Razorpay test mode is for testing only and does not move real funds.
            Use <code className="rounded bg-white/10 px-1">success@razorpay</code> or{" "}
            <code className="rounded bg-white/10 px-1">failure@razorpay</code> with test keys.
            Production payments require live credentials and configuration.
          </p>
        </div>
      </div>
      <div className="border-t border-[#f6ebd9]/15 px-5 py-4 text-center text-xs text-[#f6ebd9]/55">
        © {new Date().getFullYear()} MileStack.dev
      </div>
    </footer>
  );
}
