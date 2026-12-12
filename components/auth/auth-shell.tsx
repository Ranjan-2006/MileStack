import Image from "next/image";
import Link from "next/link";

import { Card, CardContent, CardHeader } from "@/components/ui/card";

/**
 * Shared auth layout: a Primary (#6A2C4A) brand header and a card surface in
 * the Background tone (#F6EADB). Everything sits on the warm canvas.
 */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="min-h-[calc(100vh-4rem)] bg-background">
      <div className="container flex flex-col items-center justify-center py-14">
        <Link href="/" className="mb-8 flex items-center gap-2 text-primary">
          <Image
            src="/logo-mark.png"
            alt=""
            width={40}
            height={40}
            className="h-10 w-10 rounded-xl object-cover ring-1 ring-primary/15"
          />
          <span className="text-xl font-semibold tracking-tight">
            MileStack<span className="text-primary/60">.dev</span>
          </span>
        </Link>

        <Card className="w-full max-w-md border-border bg-card shadow-lg">
          <CardHeader className="space-y-1.5 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-primary">{title}</h1>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </CardHeader>
          <CardContent className="space-y-5">{children}</CardContent>
        </Card>

        {footer && (
          <p className="mt-6 text-center text-sm text-muted-foreground">{footer}</p>
        )}
      </div>
    </main>
  );
}
