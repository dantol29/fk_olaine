import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getArticles } from "@/lib/jaunumi-server";

export async function HomeNews() {
  const articles = (await getArticles()).slice(0, 6);
  if (!articles.length) return null;
  return <section aria-labelledby="home-news-heading" className="bg-club-navy px-6 pt-3 pb-12 sm:px-10 sm:pt-4 sm:pb-16 lg:px-14">
    <div className="mx-auto max-w-[1280px] 2xl:max-w-[1600px]">
      <h2 id="home-news-heading" className="mb-7 text-2xl font-semibold uppercase text-white sm:text-3xl">Jaunumi</h2>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{articles.map((article) => <Link key={article.slug} href={article.path} className="group grid grid-cols-[112px_1fr] overflow-hidden rounded-3xl bg-club-navy-light/55 bg-linear-to-br from-sky-400/10 via-transparent transition-colors hover:bg-club-navy-light focus-visible:outline-white sm:block">
        <div className="relative min-h-28 overflow-hidden bg-club-navy sm:aspect-[16/9]"><Image src={article.image} alt="" fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 112px" className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" /></div>
        <div className="p-4 sm:p-5"><p className="text-xs font-medium text-white/60">{article.date}</p><h3 className="mt-2 text-base leading-snug font-semibold text-white group-hover:text-white/80 sm:text-lg">{article.title}</h3></div>
      </Link>)}</div>
      <div className="mt-8 flex justify-center"><Link href="/jaunumi" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-5 text-sm font-semibold text-white transition hover:bg-white/20 focus-visible:outline-white">Visi jaunumi <ArrowRight className="size-4" aria-hidden="true" /></Link></div>
    </div>
  </section>;
}
