import type { Metadata } from "next";
import { Github, Linkedin, Mail, type LucideIcon } from "lucide-react";

import { Footer } from "@/components/site/footer";

export const metadata: Metadata = {
  title: "About Us — MileStack.dev",
  description:
    "Meet the developers behind MileStack.dev, a milestone-based escrow platform for clients and freelancers.",
};

/**
 * Team members. Edit the demo values below.
 *
 * photo: a file in `public/team/`, for example "/team/name.jpg".
 * github, linkedin, email: full values, for example "https://github.com/name".
 * An empty value hides that icon.
 */
const DEVELOPERS: {
  name: string;
  role: string;
  bio: string;
  photo: string;
  github: string;
  linkedin: string;
  email: string;
}[] = [
  {
    name: "Omm Prakash Khilar",
    role: "Frontend Dev",
    bio: "Built and Refined the frontend to create a polished, visually appealing and interactive experience.",
    photo: "/team/Omm.jpeg",
    github: "https://github.com/OpKhilar",
    linkedin: "https://www.linkedin.com/in/opkhilar",
    email: "khilaromm86@gmail.com",
  },
  {
    name: "Ranjan Kumar Sahoo",
    role: "Backend Dev",
    bio: "Setup the Payment Integration and authentication system",
    photo: "/team/Ranjan.jpeg",
    github: "https://github.com/Ranjan-2006",
    linkedin: "https://www.linkedin.com/in/ranjan-kumar-sahoo-1580822b7?utm_source=share_via&utm_content=profile&utm_medium=member_android",
    email: "rkumarsahoo638@gmail.com",
  },
  {
    name: "Ananya Ashoka",
    role: "Database Architect",
    bio: "Worked as the backend and database architect.",
    photo: "/team/Ananya.jpeg",
    github: "https://github.com/AnanyaAshoka26",
    linkedin: "https://www.linkedin.com/in/ananya-ashoka-1358303a1",
    email: "ashokaananya691@gmail.com",
  },
  {
    name: "Sonalika Priyadarshini Nayak",
    role: "UI/UX Designer",
    bio: "Designed the UI/UX and setup the foundational frontend layout",
    photo: "/team/Sonalika.jpeg",
    github: "https://github.com/sonalikapriyadarshininayak",
    linkedin: "https://www.linkedin.com/in/sonalika-priyadarshini-nayak-0ba125395?utm_source=share_via&utm_content=profile&utm_medium=member_android",
    email: "sonalikapriyadarshininayak@gmail.com",
  },
  {
    name: "Ashutosh Satpathy",
    role: "QA and DevOps",
    bio: "Contributed in QA and Deployment",
    photo: "/team/Ashutosh.jpeg",
    github: "https://github.com/ashutosh-07-xy",
    linkedin: "https://www.linkedin.com/in/ashutoshsatpathy",
    email: "satpathyashutosh2025@gmail.com",
  },
];

function SocialLink({
  href,
  label,
  icon: Icon,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
}) {
  const isExternal = /^https?:\/\//.test(href);

  return (
    <a
      href={href}
      aria-label={label}
      {...(isExternal
        ? { target: "_blank", rel: "noopener noreferrer" }
        : {})}
      className="flex h-9 w-9 items-center justify-center rounded-full border border-primary/20 text-primary/75 transition-colors hover:bg-primary hover:text-[#f6ebd9]"
    >
      <Icon className="h-4 w-4" aria-hidden />
    </a>
  );
}

export default function AboutPage() {
  return (
    <main>
      <section className="container pb-12 pt-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.22em] text-primary/65">
            About us
          </p>
          <h1 className="mt-3 font-display text-4xl font-light leading-tight tracking-tight md:text-5xl">
            The developers behind MileStack
          </h1>
          <p className="mt-5 leading-7 text-foreground/75">
            We are a small team that cares about fair, clear freelance work. We
            built MileStack so a client and a freelancer can agree on milestones,
            review real work, and release funds without doubt.
          </p>
        </div>
      </section>

      <section className="container pb-20">
        <ul className="mx-auto flex max-w-5xl flex-wrap justify-center gap-12 sm:gap-8">
          {DEVELOPERS.map((developer) => (
            <li
              key={developer.name}
              className="group w-full max-w-sm animate-fade-in sm:w-[calc(50%-1rem)] lg:w-[calc(33.333%-1.334rem)]"
            >
              <div className="relative">
                {/* Decorative arch outline that haloes the portrait frame. */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute -inset-2 rounded-[2.4rem] rounded-t-[999px] border border-primary/25 transition-transform duration-500 ease-out group-hover:-rotate-2"
                />

                {/* Cream mat around the photo. */}
                <div className="relative rounded-[2rem] rounded-t-[999px] border border-primary/15 bg-card p-3 shadow-[0_18px_40px_-24px_rgba(69,27,43,0.55)]">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-[1.7rem] rounded-t-[999px] border border-primary/15 bg-[radial-gradient(circle_at_50%_20%,#f7d9b6,#e9c79f_55%,#d8b48a)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={developer.photo}
                      alt={`Portrait of ${developer.name}`}
                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                    />
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-3 rounded-[1.4rem] rounded-t-[999px] border border-[#f6ebd9]/60"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-7 text-center">
                <h2 className="font-display text-3xl font-light italic tracking-tight text-primary">
                  {developer.name}
                </h2>
                <p className="mt-2 text-xs font-semibold uppercase tracking-[0.2em] text-primary/60">
                  {developer.role}
                </p>

                <div className="mx-auto mt-4 flex w-32 items-center gap-2" aria-hidden>
                  <span className="h-px flex-1 bg-primary/20" />
                  <span className="h-1 w-1 rotate-45 bg-primary/40" />
                  <span className="h-px flex-1 bg-primary/20" />
                </div>

                <p className="mx-auto mt-4 max-w-xs text-sm leading-6 text-foreground/70">
                  {developer.bio}
                </p>

                <div className="mt-5 flex min-h-9 items-center justify-center gap-3">
                  {developer.github && (
                    <SocialLink
                      href={developer.github}
                      label={`${developer.name} on GitHub`}
                      icon={Github}
                    />
                  )}
                  {developer.linkedin && (
                    <SocialLink
                      href={developer.linkedin}
                      label={`${developer.name} on LinkedIn`}
                      icon={Linkedin}
                    />
                  )}
                  {developer.email && (
                    <SocialLink
                      href={`mailto:${developer.email}`}
                      label={`Email ${developer.name}`}
                      icon={Mail}
                    />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Footer />
    </main>
  );
}
