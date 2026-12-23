import { hostOf } from "@/lib/server/marketgate";
import { companyOfHost, mainOrigin } from "@/lib/market/site";

export default async function NotFound() {
  const host = await hostOf(), here = companyOfHost(host);
  return <div className="mk-wrap pt-16"><h1 className="cond text-[3rem] sm:text-[4.4rem]">This page is not here</h1><p className="mt-4 max-w-[50ch] text-[1.05rem] text-ink-2">The company may have taken it down, or the link is incomplete.</p><div className="mt-7 flex flex-wrap gap-2">{here && <a className="btn btn-primary" href="/">Company home</a>}<a className="btn btn-quiet" href={`${mainOrigin(host)}/marketplace`}>See every company</a></div></div>;
}
