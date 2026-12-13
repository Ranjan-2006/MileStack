import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Figma,
  GitPullRequest,
  Lock,
  ShieldCheck,
} from "lucide-react";

import { Footer } from "@/components/site/footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const STEPS = [
  {
    number: "01",
    icon: Lock,
    title: "Commit & post",
    text: "The client creates a project, defines milestones, and funds the work through Razorpay escrow.",
  },
  {
    number: "02",
    icon: GitPullRequest,
    title: "Work & verify",
    text: "The freelancer delivers each milestone and submits work for review, such as a pull request or design file.",
  },
  {
    number: "03",
    icon: BadgeCheck,
    title: "Approve & release",
    text: "The client reviews the submission. Approved milestone funds are released through the configured payment flow.",
  },
];

const FEATURES = [
  {
    icon: GitPullRequest,
    title: "Work you can verify",
    text: "Attach a pull request, Figma deliverable, or manual handoff to a milestone submission.",
  },
  {
    icon: ShieldCheck,
    title: "Clear milestone status",
    text: "Clients and freelancers can follow the same project and see what needs review.",
  },
  {
    icon: Lock,
    title: "A clear payment flow",
    text: "Razorpay handles payment processing while Supabase powers accounts and project data.",
  },
];

export default function HomePage() {
  return (
    <main>
      <section className="container grid items-center gap-12 py-20 md:grid-cols-2 md:py-28">
        <div className="animate-fade-in">
          <Badge variant="outline" className="mb-4 border-accent/40 text-primary">
            Milestone-based freelance escrow
          </Badge>
          <h1 className="text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            Ship work with clarity.
            <br />
            Get paid by milestone.
          </h1>
          <p className="mt-5 max-w-lg text-lg text-foreground/75">
            MileStack brings clients and freelancers together around a simple
            agreement: commit funds to milestones, submit and review real work,
            then release funds when the client approves.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button
              size="lg"
              variant="accent"
              asChild
              className="cta-lift group hover:bg-accent/90"
            >
              <Link href="/dashboard/client?intent=create">
                Post a project
                <ArrowRight
                  aria-hidden
                  className="transition-transform duration-200 group-hover:translate-x-1"
                />
              </Link>
            </Button>
            <Button
              size="lg"
              variant="outline"
              asChild
              className="cta-lift hover:border-primary/60 hover:bg-primary/10"
            >
              <Link href="/dashboard/freelancer?intent=join">
                Join as a freelancer
              </Link>
            </Button>
          </div>
        </div>

        <Card className="animate-fade-in overflow-hidden border-primary/15 bg-[#f6ebd9] shadow-lg">
          <CardHeader className="border-b border-primary/10 bg-[#451b2b] text-[#f6ebd9]">
            <Badge className="w-fit bg-[#f6ebd9]/15 text-[#f6ebd9] hover:bg-[#f6ebd9]/15">
              The MileStack loop
            </Badge>
            <CardTitle className="pt-2 text-2xl text-[#f6ebd9]">
              One shared project. Three clear steps.
            </CardTitle>
            <CardDescription className="text-[#f6ebd9]/70">
              From the first commitment to the final approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 p-6">
            {STEPS.map((step) => (
              <div key={step.number} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-primary/20 font-serif font-bold text-primary">
                  <step.icon className="h-4 w-4" aria-hidden />
                </span>
                <div>
                  <p className="font-semibold text-primary">{step.title}</p>
                  <p className="mt-1 text-sm leading-6 text-foreground/70">{step.text}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <section id="how-it-works" className="border-y border-border bg-card/60 py-20">
        <div className="container">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary/65">
            The core loop
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight">
            From commitment to approval
          </h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map((step) => (
              <li key={step.number} className="rounded-xl border border-primary/10 bg-background/70 p-6">
                <span className="font-serif text-sm font-bold tracking-widest text-primary/60">
                  {step.number}
                </span>
                <h3 className="mt-3 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-foreground/70">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="about" className="container grid gap-10 py-20 md:grid-cols-[1.2fr_0.8fr] md:items-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary/65">
            About us
          </p>
          <h2 className="mt-2 font-serif text-3xl font-bold tracking-tight md:text-4xl">
            Freelance work, with fewer uncertainties.
          </h2>
          <p className="mt-5 max-w-2xl leading-7 text-foreground/75">
            MileStack makes the agreement between a client and freelancer easier
            to follow. Clients commit funds against defined milestones. Freelancers
            deliver the work and submit it for verification. Once the client
            approves a milestone, its funds can move through the release flow.
            Project accounts and records are powered by Supabase, with Razorpay
            used for payment processing.
          </p>
          <Button className="cta-lift mt-6" variant="outline" asChild>
            <Link href="/#how-it-works">See how it works</Link>
          </Button>
        </div>
        <Card className="border-primary/15 bg-[#f6ebd9]">
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Built around real work</CardTitle>
            <CardDescription>
              A shared record keeps the project conversation grounded in deliverables.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
              <p className="text-sm leading-6">Supabase manages authentication and project data.</p>
            </div>
            <div className="flex items-start gap-3">
              <Figma className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
              <p className="text-sm leading-6">Milestones can include submissions such as code or design work.</p>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
              <p className="text-sm leading-6">Razorpay provides the configured payment integration.</p>
            </div>
          </CardContent>
        </Card>
      </section>

      <section id="escrow-flow" className="container pb-20">
        <h2 className="text-3xl font-bold tracking-tight">Work that can be reviewed</h2>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {FEATURES.map((feature) => (
            <Card key={feature.title} className="border-border/80">
              <CardHeader>
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-primary">
                  <feature.icon className="h-5 w-5" aria-hidden />
                </span>
                <CardTitle className="text-lg">{feature.title}</CardTitle>
                <CardDescription>{feature.text}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      <section className="container pb-20">
        <Card className="border-accent/20 bg-primary text-primary-foreground shadow-lg">
          <CardContent className="flex flex-col items-center justify-between gap-6 py-10 text-center md:flex-row md:text-left">
            <div>
              <h2 className="text-2xl font-bold text-primary-foreground md:text-3xl">
                Ready to start with a clear milestone plan?
              </h2>
              <p className="mt-2 text-primary-foreground/75">
                Post a project or join a project as a freelancer.
              </p>
            </div>
            <Button size="lg" variant="accent" className="cta-lift shrink-0" asChild>
              <Link href="/dashboard/client?intent=create">
                Post a project <ArrowRight aria-hidden />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      <section className="border-t border-border bg-card/60 py-8">
        <div className="container flex flex-wrap items-center justify-center gap-x-10 gap-y-3 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden /> Project and milestone records in Supabase
          </span>
          <span className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden /> Razorpay payment integration
          </span>
        </div>
      </section>

      <Footer />
    </main>
  );
}
