import Link from "next/link";
export default function NotFound() {
  return <div className="mk-wrap pt-16"><h1 className="cond text-[3rem] sm:text-[4.4rem]">This page is not on the marketplace</h1><p className="mt-4 max-w-[50ch] text-[1.05rem] text-ink-2">The company may have taken it down, or the link is incomplete.</p><div className="mt-7 flex flex-wrap gap-2"><Link className="btn btn-primary" href="/marketplace/stones">See stones in stock</Link><Link className="btn btn-quiet" href="/marketplace/companies">See companies</Link></div></div>;
}
