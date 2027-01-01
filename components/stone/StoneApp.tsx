"use client";
import { isDesktop } from "@/lib/license-offline";
import ManageShell from "@/components/market/ManageShell";
import { MARKET_PUBLIC, MARKET_URL } from "@/lib/market/open";
import { OPEN_SHORTCUTS, ShortcutHelp, useShortcuts, type ShortcutState } from "./Shortcuts";
import { HeaderTools } from "./Inbox";
import { ReminderSender } from "./Reminders";
import { WhatsAppSender } from "./WhatsApp";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setMoneyHidden } from "@/lib/stone/calc";
import Link from "next/link";
import { ArrowUpRight, BookOpenCheck, Boxes, Building2, Check, ChevronDown, ChevronsUpDown, Eye, Globe, IndianRupee, LifeBuoy, Factory, ReceiptText, HardHat, LayoutDashboard, LogOut, Mountain, Package, Scissors, Settings, ShoppingCart, Store, Truck, UserCog, Users, Wallet } from "lucide-react";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { LangCorner, LangSwitch, useHindi } from "./LangSwitch";
import InstallApp from "@/components/InstallApp";
import { useStone, type StoneMode } from "@/lib/stone/store";
import { ledgersSet, level, roleLabel, type AreaKey, type Level, type Me, type Perms } from "@/lib/stone/perm";
import { hasBlocks, jobOnly, jwOutOn, modulesOf } from "@/lib/stone/modules";
import type { Firm, Modules, PartyKind, StoneDB } from "@/lib/stone/types";
import { kindLabel, orderedFirms, scope, tagNew } from "@/lib/stone/firms";
import { applyTheme, clearTheme, isTheme, myTheme } from "@/lib/stone/themes";
import { isDemo } from "@/lib/demo";
import { packOf, usable, type Pack } from "@/lib/license";
import type { PackLock } from "@/lib/stone/pack";
import { codeFits, onlyPackChanges, packLock } from "@/lib/stone/pack";
import type { SyncState as DriveSyncState } from "@/lib/stone/drivesync";
import { useDriveSync, webPlan } from "./DriveSync";
import { PACKS } from "@/lib/license";
import { LockScreen, PlanDrawer, useLicense } from "./License";
import OfflineSetup from "./OfflineSetup";
import OfflineLogin from "./OfflineLogin";
import StartScreen from "./StartScreen";
import { UpdateBanner, useUpdates, useWebUpdates, type Updates, type WebUpdates } from "./Updates";
import { offlineAuth, type DriveUser } from "@/lib/offline-auth";
import { usageLog } from "@/lib/usage-offline";
import { trackWebUse } from "@/lib/usage-web";
import Overview from "./Overview";
import Inventory from "./Inventory";
import Unit from "./Unit";
import Efficiency from "./Efficiency";
import JobWork from "./JobWork";
import JobOut from "./JobOut";
import TrolleyPlanner from "./TrolleyPlanner";
import Depot from "./Depot";
import StoresView from "./Stores";
import Labour from "./Labour";
import Purchases from "./Purchases";
import Parties from "./Parties";
import Ledgers, { type LedgerTab } from "./Ledgers";
import SettingsView from "./SettingsView";
import Team from "./Team";
import TallyView from "./TallyView";
import Scan from "./Scan";
import Auth from "./Auth";
import Help from "./Help";
import Services from "./Services";
import Market, { newLeads, useMarket } from "./Market";
import { mainFirm, pageFirm, pageSettings } from "@/lib/market/firm";
import GlobalSearch from "./Search";
import Pricing from "@/components/Pricing";
import { PageTabs, PhoneTabs, PhoneTop, phoneMenu, type FirmItem } from "./Phone";
import Tour from "./Tour";
import { usePhone } from "./ui";

export type View = "overview" | "inventory" | "unit" | "jobout" | "trolley" | "stores" | "purchases" | "sales" | "parties" | "tally" | "team" | "settings" | "services" | "pricing" | "help" | "scan" | "labour" | "ledgers" | "market";

/** Sections that were merged into others; old links still land in the right place. */
const MOVED: Record<string, [View, string]> = { mines: ["inventory", "blocks"], depot: ["inventory", "slabs"], trade: ["purchases", "import"], trace: ["inventory", "blocks"] };
export type Ctx = {
  db: StoneDB;
  update: (fn: (d: StoneDB) => void) => void;
  go: (v: View, sub?: string) => void;
  sub: string;
  reset: (empty?: boolean) => void;
  replace: (db: StoneDB) => void;
  /** Pen drive: sync with the web account (Settings → Web account sync). */
  driveSync?: { state: DriveSyncState | null; run: () => void };
  /** Web account: Combo version (web + pen drive in sync) until this day, or null for web only. */
  webCombo?: string | null;
  mode: StoneMode;
  me: Me | null;
  /** The owner: of the account on the web, of the drive in the pen drive edition. The demo is always the owner's view. */
  owner: boolean;
  /** Owner / admin: the pen drive and installed app, the account owner, or the Manager / partner role. Only they may delete entries. */
  admin: boolean;
  perms: Perms;
  can: (a: AreaKey) => Level;
  edit: (a: AreaKey) => boolean;
  costs: boolean;
  /** Settings → Valuations and prices: false when the company has switched money figures off. */
  money: boolean;
  mods: Modules;
  say: (text: string, tone?: "neg" | "good" | "plain") => void;
  /** The whole group's data, for lookups across firms. db is what the selected firm sees. */
  root: StoneDB;
  firms: Firm[];
  firm: Firm | null;
  setFirm: (id: string | null) => void;
  /** Pen drive edition: the package of its licence (Silver, Gold, Platinum). Null elsewhere: no firm limits. */
  pack?: Pack | null;
  /** Pen drive past its package: what is view only and which firms are kept in use. Null when it fits. */
  lock?: PackLock | null;
  /** Pen drive EXE: updates (check, install, restart). Off elsewhere. */
  updates?: Updates;
  /** Website and installed app (Windows, Mac, phones): a newer version is live. Off in the pen drive edition. */
  web?: WebUpdates;
};

export type NavChild = { sub: string; label: string; show: boolean };
export type NavItem = { key: View; label: string; icon: typeof Mountain; show: boolean; children?: NavChild[] };

/** Masters each kind of business keeps. A quarry keeps its own mines; buyers keep suppliers and qualities. */
export function masterKinds(mods: Modules): NavChild[] {
  const buys = mods.buyBlocks || mods.imports || mods.processing || mods.trading || mods.depot;
  return [
    { sub: "customer", label: "Customers", show: true },
    { sub: "supplier", label: "Suppliers", show: buys && !jobOnly(mods) },
    { sub: "vendor", label: "Vendors", show: true },
    { sub: "transporter", label: "Transporters", show: true },
    { sub: "quality", label: "Quality", show: buys },
    { sub: "godown", label: "Godowns", show: (mods.buyBlocks || mods.processing || mods.imports || jwOutOn(mods)) && !jobOnly(mods) },
    { sub: "factory", label: "Factories", show: (hasBlocks(mods) || mods.depot || mods.trading) && !jobOnly(mods) },
    { sub: "jobworker", label: "Job workers", show: jwOutOn(mods) },
    { sub: "mine", label: "Mines", show: mods.quarry },
  ];
}

/** Settings, split into sub-pages by what they are about. */
export const settingsTabs = (mods: Modules): NavChild[] => [
  { sub: "company", label: "Company", show: true },
  { sub: "money", label: "Prices & accounts", show: true },
  { sub: "production", label: "Production", show: !!(mods.quarry || mods.processing || mods.jobwork || hasBlocks(mods)) },
  { sub: "market", label: "Marketplace", show: true },
  { sub: "menu", label: "Menu", show: true },
  { sub: "data", label: "Data & backup", show: true },
  { sub: "account", label: "Plan & updates", show: true },
];

export function navFor(mods: Modules, can: (a: AreaKey) => Level, perms: Perms): NavItem[] {
  const v = (a: AreaKey) => can(a) !== "none";
  const own = ledgersSet(perms); // Ledgers given as an access of its own
  const blocksOn = (hasBlocks(mods) && (v("blocks") || v("processing"))) || ((mods.depot || mods.trading) && v("blocks")) || (mods.quarry && v("quarry"));
  const slabsOn = (mods.depot || mods.trading || mods.processing || mods.imports) && (v("stock") || v("processing") || v("sales"));
  const buyOn = !jobOnly(mods) && (((mods.buyBlocks || mods.imports || mods.processing || jwOutOn(mods)) && v("blocks")) || ((mods.trading || mods.depot) && slabBuys(can)));
  const floorOn = v("blocks") || v("processing");
  const jobOn = !!mods.jobwork && v("jobwork");
  // The unit opens into its floor, its efficiency (slab output per machine) and, when it cuts for others, its job orders
  const unitKids = [{ sub: "floor", label: "Production floor", show: floorOn }, { sub: "efficiency", label: "Manufacturing efficiency", show: v("processing") || v("jobwork") }, ...(mods.jobwork ? [{ sub: "jobwork", label: "Job work", show: jobOn }] : [])];
  return [
    { key: "overview", label: "Dashboard", icon: LayoutDashboard, show: true },
    // The public marketplace: the company's page, what of its stock is on it, and buyers' enquiries. Drawn apart from the rest (MARKET_NAV).
    { key: "market", label: "Marketplace", icon: Store, show: v("sales") || v("stock") || can("settings") === "edit", children: [{ sub: "page", label: "My page", show: true }, { sub: "stock", label: "Stock and prices", show: v("stock") || v("sales") || v("blocks") }, { sub: "leads", label: "Enquiries", show: v("sales") }] },
    { key: "inventory", label: "Inventory", icon: Boxes, show: (blocksOn || slabsOn) && !jobOnly(mods), children: [{ sub: "blocks", label: "Blocks", show: blocksOn }, { sub: "slabs", label: "Slabs", show: slabsOn }, { sub: "gallery", label: "Gallery", show: blocksOn || slabsOn }, { sub: "find", label: "Find by photo", show: blocksOn || slabsOn }, { sub: "cutplan", label: "Cut planner", show: blocksOn || (mods.processing && v("processing")) }] },
    { key: "unit", label: "Manufacturing unit", icon: Factory, show: mods.processing && (floorOn || jobOn), children: unitKids },
    { key: "jobout", label: "Job work", icon: Scissors, show: jwOutOn(mods) && v("blocks") && !jobOnly(mods) },
    // Saw trolleys in the unit, and trucks taking blocks to a job worker.
    { key: "trolley", label: "Trolley planner", icon: Truck, show: ((mods.processing && floorOn) || jobOn || (jwOutOn(mods) && v("blocks"))) },
    { key: "stores", label: "Stores", icon: Package, show: mods.stores && v("stores") },
    { key: "labour", label: "Labour", icon: HardHat, show: v("labour") && (mods.processing || mods.quarry || mods.stores) },
    { key: "purchases", label: "Purchases", icon: ShoppingCart, show: buyOn },
    { key: "sales", label: "Sales", icon: ReceiptText, show: v("sales") && !jobOnly(mods) },
    // Without the costs right only what customers owe: the other ledgers show what was paid for stone and work.
    { key: "ledgers", label: "Ledgers", icon: Wallet, show: v("ledgers"), children: [
      { sub: "customer", label: "Customers (receivable)", show: own || v("sales") || v("jobwork") },
      { sub: "supplier", label: "Suppliers (payable)", show: perms.costs && (own || v("blocks")) && !jobOnly(mods) },
      { sub: "vendor", label: "Vendors (payable)", show: perms.costs && (own || v("blocks") || v("stores") || v("quarry")) && !jobOnly(mods) },
      { sub: "transporter", label: "Transporters", show: perms.costs && (own || v("blocks") || v("sales")) },
      { sub: "factory", label: "Factories (payable)", show: perms.costs && (own || v("blocks")) && (hasBlocks(mods) || mods.depot || mods.trading) && !jobOnly(mods) },
      { sub: "jobwork", label: "Job work", show: perms.costs && ((jwOutOn(mods) && (own || v("blocks"))) || (!!mods.jobwork && (own || v("jobwork")))) },
    ] },
    { key: "parties", label: "Masters", icon: Users, show: v("parties"), children: masterKinds(mods) },
    { key: "tally", label: "Tally", icon: BookOpenCheck, show: v("tally") },
    { key: "team", label: "Team", icon: UserCog, show: perms.team },
    { key: "settings", label: "Settings", icon: Settings, show: v("settings"), children: settingsTabs(mods) },
    { key: "services", label: "Website and services", icon: Globe, show: perms.team || can("settings") === "edit" },
    { key: "pricing", label: "Pricing", icon: IndianRupee, show: perms.team || can("settings") === "edit" },
    { key: "help", label: "How to use", icon: LifeBuoy, show: true },
  ];
}

/** Sections that always stay in the menu: the dashboard, and Settings, where the others are switched back on. */
export const MENU_FIXED: string[] = ["overview", "settings"];
/** Sections that stay out of the menu until the company switches them on in Settings → Menu. */
export const MENU_OFF_BY_DEFAULT: string[] = ["trolley"];
/** What is switched off: hidden sections, plus the off-by-default ones not switched on. */
export const menuOff = (s?: { hiddenNav?: string[]; shownNav?: string[] } | null) => [...(s?.hiddenNav ?? []), ...MENU_OFF_BY_DEFAULT.filter((k) => !s?.shownNav?.includes(k))];
/** Settings → Menu: drop the sections and sub-items the company switched off ("stores", "inventory:gallery"). */
export function withMenu(items: NavItem[], hidden?: string[]): NavItem[] {
  if (!hidden?.length) return items;
  const off = new Set(hidden);
  return items.map((n) => {
    const children = n.children?.map((c) => ({ ...c, show: c.show && !off.has(`${n.key}:${c.sub}`) }));
    // Always-shown sections stay; only their sub-pages can be left out (e.g. desktop-only Settings pages on a phone).
    if (MENU_FIXED.includes(n.key)) return { ...n, children };
    const show = n.show && !off.has(n.key) && (!children || children.some((c) => c.show));
    return { ...n, show, children };
  });
}

/** `solo`: only the marketplace pages, inside the marketplace site (app/marketplace/manage). */
export default function StoneApp({ mode, initialView, initialSub, solo = false }: { mode: StoneMode; initialView?: View; initialSub?: string; solo?: boolean }) {
  // Pen drive edition: who signed in. The password is asked once each time Sankhya OS opens.
  const [driveUser, setDriveUser] = useState<DriveUser | null>(null);
  useEffect(() => { if (mode === "offline") setDriveUser(offlineAuth.current()); }, [mode]);
  const member = driveUser && driveUser !== "owner" ? driveUser : null;
  const signedIn = !!driveUser;
  const store = useStone(mode, member);
  useHindi();
  const { db, update, reset, replace, saveError, saving, status, me, perms: perms0, notice, say, signOut, reload, createOffline, backupCloud } = store;
  // Settings → Valuations and prices off: nobody sees costs or ledgers, and every ₹ figure shows as "₹ —".
  // Each side has its own switch: the web follows hideMoney, the pen drive hideMoneyDrive. Both sync with the records.
  const money = !(mode === "offline" ? db?.settings.hideMoneyDrive : db?.settings.hideMoney);
  setMoneyHidden(!money);
  const perms = useMemo<Perms>(() => (money ? perms0 : { ...perms0, costs: false, areas: { ...perms0.areas, ledgers: "none" } }), [perms0, money]);
  const owner = mode === "demo" || (mode === "offline" ? !member : !!me?.isOwner);
  // Licence of this account or pen drive: trial, subscription, or locked. Never for the sample company.
  // A company account's licence arrives with its data and is enforced by the server on every read and save.
  const lic0 = useLicense(mode, mode === "offline" || !!me?.isOwner, status === "ready" || status === "locked", store.lic);
  // Pen drive: a package code is checked against the firms on the drive before it is sent (a used code can't be undone).
  const lic = mode === "offline" ? { ...lic0, activate: async (code: string) => (db ? codeFits(code, db.settings) : null) ?? lic0.activate(code) } : lic0;
  // Activated from the lock screen: open the workspace.
  // The shared demo account we give to customers: a real account, but nothing to buy or refer in it.
  const shared = mode === "cloud" && isDemo(me);
  const licOk = !!lic.state && usable(lic.state);
  useEffect(() => { if (status === "locked" && licOk) reload(); }, [status, licOk, reload]);
  const [plan, setPlan] = useState(false);
  const market = useMarket(mode === "cloud" && status === "ready" && (MARKET_PUBLIC || !!me?.market));
  const up = useUpdates();
  const web = useWebUpdates(mode !== "offline");
  // Pen drive linked to the web account: records kept the same both ways whenever online.
  const driveSync = useDriveSync(mode === "offline" && signedIn && status === "ready", store.full, replace);
  const webLic = mode === "offline" ? webPlan(driveSync.state) : null;
  // Pen drive: count days used and active minutes per screen on the drive, once the workspace is open.
  useEffect(() => { if (mode === "offline" && signedIn && status === "ready") return usageLog.start(); }, [mode, signedIn, status]);
  // Company account (web and installed app): the same count, sent to /admin every few minutes. Never for the sample company.
  useEffect(() => { if (mode === "cloud" && me?.orgId && status === "ready") return trackWebUse(me.orgId); }, [mode, me?.orgId, status]);
  const [view, setView] = useState<View>(MOVED[initialView ?? ""]?.[0] ?? initialView ?? "overview");
  const [keys, setKeys] = useState(false);
  // /stone?demo=1, the link we give with the demo ID, asks for it even when this browser is signed in to another account.
  const [askDemo, setAskDemo] = useState(false);
  useEffect(() => { if (mode === "cloud" && new URLSearchParams(window.location.search).get("demo")) setAskDemo(true); }, [mode]);
  const authDone = useCallback(() => {
    if (new URLSearchParams(window.location.search).get("demo")) window.history.replaceState(null, "", "/stone");
    setAskDemo(false);
    reload();
  }, [reload]);
  const openKeys = useCallback(() => setKeys(true), []);
  const keysState = useRef<ShortcutState>(null);
  useShortcuts(keysState, openKeys);
  useEffect(() => { window.addEventListener(OPEN_SHORTCUTS, openKeys); return () => window.removeEventListener(OPEN_SHORTCUTS, openKeys); }, [openKeys]);
  const [sub, setSub] = useState(MOVED[initialView ?? ""]?.[1] ?? initialSub ?? "");
  const [openNav, setOpenNav] = useState<Set<View>>(new Set());
  // Groups the user folded up while a page inside them is open.
  const [closedNav, setClosedNav] = useState<Set<View>>(new Set());
  const phone = usePhone();

  useEffect(() => {
    if (initialView) return;
    const p = new URLSearchParams(window.location.search);
    const v = p.get("v");
    if (v === "market") { window.location.replace(`/marketplace/manage${p.get("t") ? `?t=${p.get("t")}` : ""}`); return; } // its old place
    if (v && MOVED[v]) { setView(MOVED[v][0]); setSub(MOVED[v][1]); return; }
    if (v) setView(v as View);
    setSub(p.get("t") ?? "");
  }, [initialView]);

  const base = mode === "demo" ? "/stone/demo" : mode === "offline" ? "/stone/offline" : "/stone";
  // Bumped on every navigation so a sidebar click leaves an open full-page form
  const [navN, setNavN] = useState(0);
  // The marketplace is a site of its own and always opens in a new tab. The pen drive opens it on the website, in the computer's browser.
  const marketTab = (v: View) => v === "market" && !solo;
  const go = (v: View, t = "") => {
    if (marketTab(v)) { window.open(marketUrl, "_blank", "noopener"); return; }
    if (solo) {
      if (v !== "market") { window.open(`${base}?v=${v}${t ? `&t=${t}` : ""}`, "_blank", "noopener"); return; }
      setNavN((n) => n + 1); setSub(t); { const p = new URLSearchParams(); if (t && t !== "page") p.set("t", t); if (soloFirm) p.set("firm", soloFirm); window.history.replaceState(null, "", `/marketplace/manage${p.size ? `?${p}` : ""}`); }; window.scrollTo({ top: 0 });
      return;
    }
    setNavN((n) => n + 1);
    setOpenNav((o) => (o.size === 1 && o.has(v) ? o : new Set([v]))); // one group open at a time
    setClosedNav((o) => { if (!o.has(v)) return o; const x = new Set(o); x.delete(v); return x; });
    setView(v);
    setSub(t);
    const p = new URLSearchParams();
    if (v !== "overview") p.set("v", v);
    if (t) p.set("t", t);
    const qs = p.toString();
    // On a phone the Back button goes to the section before, instead of leaving the app.
    const url = `${base}${qs ? `?${qs}` : ""}`;
    if (phone && url !== window.location.pathname + window.location.search) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (!phone) return;
    const back = () => {
      const p = new URLSearchParams(window.location.search);
      setNavN((n) => n + 1);
      setView((p.get("v") as View) ?? initialView ?? "overview");
      setSub(p.get("t") ?? (p.get("v") ? "" : initialSub ?? ""));
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [phone, initialView, initialSub]);

  // Colour theme: the person's own pick, else the company's. Only inside the workspace.
  const orgTheme = db?.settings.dashboard?.theme;
  useEffect(() => {
    if (!db) return;
    try { if (isTheme(orgTheme)) localStorage.setItem("karobar360.palette.org", orgTheme); else localStorage.removeItem("karobar360.palette.org"); } catch {}
    applyTheme(myTheme() ?? (isTheme(orgTheme) ? orgTheme : null));
  }, [orgTheme, !!db]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTheme(), []);

  const firmKey = `k360-firm-${me?.orgId ?? mode}`;
  // The firm picked last time is read while drawing, so the page opens in it instead of switching a moment later.
  const [firmPick, setFirmPick] = useState<{ key: string; id: string | null } | null>(null);
  const firmId = firmPick?.key === firmKey ? firmPick.id : readFirm(firmKey);
  // People limited to some firms of the group see only those; with one firm they stay inside it.
  const allFirms = orderedFirms(db?.settings);
  const myFirms = perms.firms?.length ? allFirms.filter((f) => perms.firms!.includes(f.id)) : allFirms;
  const firms = allFirms;
  const lockedFirm = allFirms.length > 1 && !!perms.firms?.length;
  // The marketplace's own pages are always one firm's: the one in the address, else the one picked in the dashboard, else distribution.
  const [soloFirm] = useState(() => (solo && typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("firm") : null));
  const firm = allFirms.length > 1 && solo ? myFirms.find((f) => f.id === soloFirm) ?? myFirms.find((f) => f.id === firmId) ?? myFirms.find((f) => f.id === mainFirm(db?.settings)) ?? myFirms[0] ?? null : allFirms.length > 1 ? myFirms.find((f) => f.id === firmId) ?? (lockedFirm ? myFirms[0] ?? null : null) : null;
  const setFirm = (id: string | null) => { setFirmPick({ key: firmKey, id }); try { if (id) localStorage.setItem(firmKey, id); else localStorage.removeItem(firmKey); } catch {} };
  const marketUrl = `${mode === "offline" ? "https://www.sankhyaos.co.in" : ""}${MARKET_URL}/open${firm ? `?firm=${encodeURIComponent(firm.id)}` : ""}`;
  const vdb = useMemo(() => (db ? scope(db, firm?.id ?? null) : db), [db, firm?.id]);
  const mods = useMemo(() => modulesOf(vdb?.settings), [vdb?.settings]);
  // Pen drive edition: no Tally (it has no internet link to a Tally PC).
  // Pen drive past its package: view only, except inside the firms the owner kept in use (Settings → Package).
  const pack = mode === "offline" && !webLic ? packOf(lic.state?.info) : null;
  const lock = db ? packLock(pack, db.settings, firm?.id ?? null) : null;
  const can = (a: AreaKey) => {
    const l = mode === "offline" && a === "tally" ? "none" : level(perms, a);
    return lock?.readOnly && l === "edit" ? "view" : l;
  };
  // A preview for now: the people the server marks, and the pen drive app.
  const seesMarket = MARKET_PUBLIC || (mode === "cloud" ? !!me?.market : mode === "offline" && isDesktop());
  const nav = withMenu(navFor(mods, can, perms), menuOff(db?.settings)).filter((n) => n.show && !(mode === "offline" && n.key === "pricing") && (n.key !== "market" || seesMarket));
  const canFirms = owner && can("settings") === "edit";
  // What the search box may open: only sections this person can see.
  const searchScope = {
    views: new Set<string>(nav.filter((n) => n.key !== "unit" || (n.children ?? []).some((c) => c.sub === "jobwork" && c.show)).map((n) => n.key)),
    parties: new Set<string>((nav.find((n) => n.key === "parties")?.children ?? []).filter((c) => c.show).map((c) => c.sub)),
  };

  if (status === "signedout" || askDemo) return <Auth onDone={authDone} />;
  if (status === "setup") return <><OfflineSetup onDone={(s) => { setDriveUser("owner"); createOffline(s); }} /><LangCorner /></>;
  if (status === "error") {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        <div><div className="text-lg font-semibold">Could not load your workspace</div><p className="mt-2 text-ink-2">Check the internet connection and try again.</p><button className="btn btn-primary mt-5" onClick={reload}>Try again</button></div>
      </div>
    );
  }
  const download = (d: StoneDB) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: "application/json" }));
    a.download = `sankhyaos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  // The server refused the data: the trial or the paid year has ended. Only a backup can still be taken.
  if (status === "locked") {
    if (!lic.state || usable(lic.state)) return <div className="grid min-h-screen place-items-center text-ink-3">Checking your plan…</div>;
    return <LockScreen lic={lic} company={me?.orgName ?? ""} onBackup={async () => { const d = await backupCloud(); if (d) download(d); else say("Could not download the backup. Try again.", "neg"); }} />;
  }
  if (!db || status === "loading") {
    return <StartScreen />;
  }
  if (mode === "offline" && !signedIn) return <><OfflineLogin company={db.settings.company} onDone={() => setDriveUser(offlineAuth.current())} /><LangCorner /></>;
  if (mode !== "demo" && !lic.state) return <StartScreen />;
  if (mode !== "demo" && lic.state && !usable(lic.state) && !webLic) return <LockScreen lic={lic} company={db.settings.company} onBackup={() => download(db)} />;

  // Pen drive: back to the password screen, so someone else can sign in.
  const leaveDrive = () => { offlineAuth.signOut(); setFirm(null); go("overview"); setDriveUser(null); };
  const fUpdate = (fn: (d: StoneDB) => void) => {
    // View only: a change is tried on a copy first and refused unless it only picks firms or switches sections off.
    if (lock?.readOnly) {
      const probe = structuredClone(db);
      fn(probe);
      if (!onlyPackChanges(db, probe)) { say(`View only under the ${PACKS[pack!].label} package. Renew, or work in a firm kept in use (Settings → Package).`, "neg"); return; }
    }
    upd(fn);
  };
  const upd = (fn: (d: StoneDB) => void) => update((d) => {
    if (!firm) { fn(d); return; }
    const before = { ...d, blocks: [...d.blocks], lots: [...d.lots], sales: [...d.sales], mineCosts: [...d.mineCosts], jobs: [...d.jobs], shipments: [...d.shipments], damages: [...d.damages], jobwork: [...(d.jobwork ?? [])], labour: [...(d.labour ?? [])], payments: [...(d.payments ?? [])], counts: [...(d.counts ?? [])], sawRuns: [...(d.sawRuns ?? [])], quotes: [...(d.quotes ?? [])] };
    fn(d);
    tagNew(before, d, firm.id);
  });
  const ctx: Ctx = { db: vdb!, update: fUpdate, go, sub, reset, replace: member ? () => say("Only the owner can do this.", "neg") : replace, driveSync, webCombo: mode === "cloud" ? lic.state?.info.combo ?? null : null, mode, me, owner, admin: owner || me?.role === "manager", perms, can, edit: (a) => can(a) === "edit", costs: perms.costs, money, mods, say, root: db, firms, firm, setFirm, pack, lock, updates: up, web };
  const fresh = newLeads(market.info?.leads ?? [], firm?.id);
  const allowed = view === "scan" || nav.some((n) => n.key === view);
  const shown: View = allowed ? view : "overview";
  const current = nav.find((n) => n.key === shown);
  const kids = (n: NavItem) => (n.children ?? []).filter((c) => c.show);
  // A section with sub-items shows the one asked for, else its first; inner tabs (Extraction costs) belong to Blocks.
  const child = current?.children ? kids(current).find((c) => c.sub === sub.split(":")[0]) ?? (current.key === "inventory" && ["costs", "pertonne"].includes(sub) ? kids(current).find((c) => c.sub === "blocks") : undefined) ?? kids(current)[0] : undefined;
  const childSub = child?.sub ?? "";
  // This person may look at the open section but change nothing in it.
  const areasHere = AREAS_OF[shown]?.(childSub).filter((a) => can(a) !== "none") ?? [];
  const viewOnly = !lock?.readOnly && areasHere.length > 0 && areasHere.every((a) => can(a) === "view");
  const tools = <HeaderTools ctx={ctx} lic={mode === "demo" ? null : lic} onPlan={() => setPlan(true)} howTo={shown !== "help" && nav.some((n) => n.key === "help") ? () => go("help") : undefined} phone={phone} />;
  const firmViewOnly = lock ? (id: string | null) => !lock.active.includes(id ?? "") : undefined;
  const pickFirm = (id: string | null) => { setFirm(id); go("overview"); };
  const openHit = (v: string, t: string, f?: string) => { if (firm && f && f !== firm.id) setFirm(f); go(v as View, t); };
  // The phone's tabs of this section; a page kept off the phone still shows its tab while it is open.
  keysState.current = { ctx, nav, on: !phone };
  const phoneKids = phone && current?.children ? kids(current).filter((c) => c.sub === childSub || (phoneMenu([current])[0]?.children ?? []).some((x) => x.show && x.sub === c.sub)) : [];

  if (solo) return (
    <ManageShell company={pageSettings(db.settings, firm?.id ?? "").name || firm?.name || db.settings.company} tabs={current ? kids(current) : []} on={childSub} onTab={(t) => go("market", t)} fresh={market.info ? newLeads(market.info.leads, firm?.id) : 0} page={`${MARKET_URL}/open${firm ? `?firm=${encodeURIComponent(firm.id)}` : ""}`} firm={firm?.id} firms={myFirms} saving={saving}>
      {shown === "market" ? <Market ctx={ctx} m={market} page={childSub === "stock" ? "stock" : childSub === "leads" ? "leads" : "page"} key={navN} /> : <p className="mk-panel p-7 text-ink-2">Your login cannot open this. Ask the owner of your company for access to stock, sales or settings.</p>}
      {notice && <div role="status" className={`enter fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-2.5 text-sm font-medium shadow-lg ${notice.tone === "neg" ? "bg-neg text-white" : "bg-ink text-ground"}`}>{notice.text}</div>}
    </ManageShell>
  );
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      {phone && (
        <PhoneTop title={shown === "scan" ? "Block" : current?.label ?? "Dashboard"} company={db.settings.company || me?.orgName || ""} firms={firms.length > 1 ? firmItems(myFirms, !lockedFirm, firmViewOnly) : []} current={firm?.id ?? null} onFirm={pickFirm} tools={tools} saving={saving}
          search={(done) => <GlobalSearch db={db} scope={searchScope} firms={firms} onOpen={(v, t, f) => { done(); openHit(v, t, f); }} />} />
      )}
      {!phone && <aside className="side no-print sticky top-0 z-30 border-b border-surface-2 bg-ground/95 backdrop-blur lg:h-screen lg:overflow-y-auto lg:border-b-0 lg:border-r lg:bg-surface/60">
        <div className="flex items-center gap-3 px-4 py-3 lg:px-5 lg:pt-5">
          <Logo href={mode === "offline" ? "/stone/offline" : "/"} />
        </div>
        {firms.length > 1 ? (
          <div data-tour="firms" className="px-3 pb-2 pt-1 lg:px-3 lg:pt-3">
            <FirmSwitcher firms={myFirms} firm={firm} allowAll={!lockedFirm} viewOnly={firmViewOnly} onPick={pickFirm} />
          </div>
        ) : (
          <div className="hidden px-5 pb-2 pt-3 lg:block">
            <div className="font-semibold leading-tight">{db.settings.company || me?.orgName}</div>
            <div className="text-sm text-ink-3">{db.settings.city || "Natural stones"}</div>
            {canFirms && <button onClick={() => go("settings", "company")} className="mt-2 inline-flex items-center gap-1.5 text-[0.82rem] font-medium text-accent hover:underline"><Building2 size={14} />Add another firm</button>}
          </div>
        )}
        <div className="px-3 pb-2 pt-1 lg:pt-2">
          <GlobalSearch db={db} scope={searchScope} firms={firms} onOpen={openHit} />
        </div>
        <nav className="scroll-thin flex gap-1 overflow-x-auto px-3 pb-3 lg:mt-2 lg:flex-col lg:overflow-visible lg:px-3" aria-label="Sections">
          {nav.map((n) => {
            const on = n.key === shown;
            const I = n.icon;
            const cs = kids(n);
            if (n.children) {
              const expanded = on ? !closedNav.has(n.key) : openNav.has(n.key);
              const toggle = () => {
                if (!on) { go(n.key, cs[0]?.sub ?? ""); return; }
                setClosedNav((o) => { const x = new Set(o); if (expanded) x.add(n.key); else x.delete(n.key); return x; });
              };
              if (marketTab(n.key)) return (
                <a key={n.key} data-tour={`nav-${n.key}`} href={marketUrl} target="_blank" rel="noopener" className="nav-market focusable flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[0.92rem] lg:my-2 lg:!py-3.5">
                  <I size={17} strokeWidth={1.9} className="shrink-0" />
                  <span className="whitespace-nowrap font-medium">{n.label}<span className="block text-[0.74rem] font-normal opacity-80 max-lg:hidden">{pageSettings(db.settings, pageFirm(db.settings, firm?.id)).on ? "Your page is live" : "See your own page"}</span></span>
                  {fresh > 0 && <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-white px-1.5 text-[0.72rem] font-semibold text-[#12382a]" aria-label={`${fresh} new enquiries`}>{fresh}</span>}
                  <ArrowUpRight size={16} className="ml-auto shrink-0" aria-hidden /><span className="sr-only">Opens in a new tab</span>
                </a>
              );
              return (
                <div key={n.key} className="flex shrink-0 gap-1 lg:flex-col">
                  <button data-tour={`nav-${n.key}`} onClick={toggle} aria-expanded={expanded} aria-current={on && !expanded ? "page" : undefined}
                    className={`focusable flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[0.92rem] transition-colors lg:py-2.5 ${on ? (expanded ? "bg-surface-2 text-ink" : "bg-accent text-accent-ink") : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>
                    <I size={17} strokeWidth={1.9} className="shrink-0" />
                    <span className="whitespace-nowrap font-medium">{n.label}</span>
                    <ChevronDown size={15} className={`ml-auto shrink-0 transition-transform ${on && !expanded ? "opacity-80" : "text-ink-3"} ${expanded ? "rotate-180" : ""}`} />
                  </button>
                  {expanded && cs.map((c) => {
                    const cOn = on && c.sub === childSub;
                    return (
                      <button key={c.sub} onClick={() => go(n.key, c.sub)} aria-current={cOn ? "page" : undefined}
                        className={`focusable flex shrink-0 items-center rounded-xl px-3 py-2 text-left text-[0.88rem] transition-colors lg:ml-6 ${cOn ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>
                        <span className="whitespace-nowrap font-medium">{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              );
            }
            return (
              <button key={n.key} data-tour={`nav-${n.key}`} onClick={() => go(n.key)} aria-current={on ? "page" : undefined}
                className={`focusable flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[0.92rem] transition-colors lg:py-2.5 ${on ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>
                <I size={17} strokeWidth={1.9} className="shrink-0" />
                <span className="whitespace-nowrap font-medium">{n.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="hidden space-y-3 px-5 pb-5 pt-6 text-[0.8rem] text-ink-3 lg:block">
          {(mode === "cloud" ? !!me : mode === "offline") && (
            <div className="rounded-xl bg-surface-2/60 px-3 py-2.5">
              <div className="font-medium text-ink">{me?.name ?? "Owner"}</div>
              <div>{me ? `${roleLabel(me.role)}${me.login ? ` · ${me.login}` : ""}` : "Full access"}</div>
              <button onClick={mode === "offline" ? leaveDrive : signOut} className="mt-1.5 inline-flex items-center gap-1.5 text-ink-2 hover:text-ink"><LogOut size={13} />Sign out</button>
            </div>
          )}
          {mode !== "demo" && !shared && lic.state?.phase === "paid" && <button onClick={() => setPlan(true)} className="block text-ink-2 hover:text-ink">Plan and referrals</button>}
          <InstallApp variant="link" className="text-ink-2" />
          <div className="flex items-center gap-3"><ThemeToggle /><LangSwitch className="-ml-1" />{nav.some((n) => n.key === "services") ? <button onClick={() => go("services", "contact")} className="hover:text-ink">Contact us</button> : <Link href="/contact" className="hover:text-ink">Contact us</Link>}{mode !== "offline" && <Link href="/" className="hover:text-ink">All industries</Link>}</div>
        </div>
      </aside>}

      <main className={`min-w-0 px-4 sm:px-6 lg:px-10 lg:pb-24 lg:pt-8 ${phone ? "phone-main pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-4" : "pb-24 pt-5"}`}>
        {phone && viewOnly && <div className="mb-3"><ViewOnly /></div>}
        {phone && current && !(shown === "settings" && !sub) && <PageTabs item={current} kids={phoneKids} on={childSub} onPick={(t) => go(current.key, t)} />}
        {/* Trial, new versions, unsaved forms and alerts live in the header's pill and bell (Inbox.tsx), not as banners.
            Only an update under way, or one waiting for a restart, stays on the page. */}
        {mode === "offline" && shown !== "settings" && <UpdateBanner up={up} onOpen={() => go("settings", "account")} active />}
        {mode === "offline" && owner && <><ReminderSender ctx={ctx} /><WhatsAppSender ctx={ctx} /></>}
        {lock && pack && <PackBanner lock={lock} pack={pack} firms={firms} firm={firm} onWork={(id) => { setFirm(id); go("overview"); }} onSettings={() => go("settings", "account")} />}
        {plan && <PlanDrawer lic={lic} company={db.settings.company} onClose={() => setPlan(false)} />}
        {shared && (
          <div className="demo-note no-print mb-4 rounded-2xl bg-accent-soft px-4 py-2.5 text-[0.86rem] lg:mb-5 lg:py-3 lg:text-[0.9rem]">
            <b>Demo account.</b> <span>Others using this demo see what you enter. Use made-up names and numbers.</span>
          </div>
        )}
        {mode === "demo" && (
          <div className="demo-note no-print mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-accent-soft px-4 py-2.5 text-[0.86rem] lg:mb-5 lg:gap-y-2 lg:py-3 lg:text-[0.9rem]">
            <span><b>Demo company.</b> <span className="max-lg:hidden">Sample data, saved only in this browser.</span></span>
            <Link href="/stone?signup=1" className="font-medium text-accent underline-offset-4 hover:underline">Create your company account</Link>
            <Link href="/stone" className="max-lg:hidden text-ink-2 underline-offset-4 hover:underline">Sign in</Link>
          </div>
        )}
        {!phone && shown !== "overview" && shown !== "scan" && shown !== "pricing" && current && (
          <div className="no-print mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-[1.75rem] font-semibold tracking-tight sm:text-[2rem]">{child ? <><span className="text-ink-3">{current.label} / </span>{child.label}</> : current.label}</h1>
            {viewOnly && <ViewOnly />}
            {saving && <span className="text-sm text-ink-3">Saving…</span>}
            <div className="ml-auto">{tools}</div>
          </div>
        )}
        {saveError && mode !== "cloud" && <div className="no-print mb-4 rounded-full bg-neg-soft px-3 py-1 text-sm text-neg">{mode === "offline" && typeof window !== "undefined" && window.k360Desktop?.records ? "Could not save to the pen drive. Check it is still plugged in and has free space, then make the change again." : "Browser storage is full. Remove photos or export a backup."}</div>}
        {shown === "overview" && <Overview ctx={ctx} tools={phone ? undefined : tools} />}
        {shown === "inventory" && <Inventory ctx={ctx} page={childSub === "slabs" ? "slabs" : childSub === "gallery" ? "gallery" : childSub === "find" ? "find" : childSub === "cutplan" ? "cutplan" : "blocks"} key={`${sub || childSub}:${navN}`} />}
        {shown === "unit" && (childSub === "jobwork" ? <JobWork ctx={ctx} key={navN} /> : childSub === "efficiency" ? <Efficiency ctx={ctx} /> : <Unit ctx={ctx} />)}
        {shown === "stores" && <StoresView ctx={ctx} key={navN} />}
        {shown === "labour" && <Labour ctx={ctx} key={navN} />}
        {shown === "jobout" && <JobOut ctx={ctx} key={navN} />}
        {shown === "trolley" && <TrolleyPlanner ctx={ctx} />}
        {shown === "purchases" && <Purchases ctx={ctx} key={navN} />}
        {shown === "sales" && <Depot ctx={ctx} key={navN} />}
        {shown === "ledgers" && <Ledgers ctx={ctx} tab={(childSub || "customer") as LedgerTab} key={sub.endsWith(":new") ? `${childSub}-${navN}` : childSub} />}
        {shown === "parties" && <Parties ctx={ctx} kind={(childSub || "customer") as PartyKind} key={childSub} />}
        {shown === "tally" && <TallyView ctx={ctx} />}
        {shown === "team" && <Team ctx={ctx} />}
        {shown === "settings" && <SettingsView ctx={ctx} market={market} />}
        {shown === "help" && <Help ctx={ctx} />}
        {shown === "services" && <Services ctx={ctx} key={navN} />}
        {shown === "pricing" && <Pricing prefill={{ name: me?.name, company: db.settings.company, phone: db.settings.phone }} />}
        {shown === "scan" && <Scan ctx={ctx} blockId={sub} />}
        {keys && <ShortcutHelp ctx={ctx} nav={nav} onClose={() => setKeys(false)} />}
      </main>
      {phone && <PhoneTabs ctx={ctx} nav={nav} shown={shown} onPlan={mode !== "demo" && !shared && lic.state ? () => setPlan(true) : undefined} onSignOut={mode === "cloud" ? signOut : mode === "offline" ? leaveDrive : undefined} />}

      <Tour ctx={ctx} view={shown} sub={childSub} menu={nav.map((n) => n.key)} phone={phone} shared={shared} />

      {notice && (
        <div role="status" className={`no-print fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto w-fit max-w-[92vw] rounded-full px-4 py-2.5 text-sm shadow-lg lg:bottom-5 ${notice.tone === "neg" ? "bg-neg text-white" : notice.tone === "good" ? "bg-accent text-accent-ink" : "bg-ink text-ground"}`}>
          {notice.text}
        </div>
      )}
    </div>
  );
}

/** The access each section goes by, to say so when someone may only look. */
const AREAS_OF: Partial<Record<View, (child: string) => AreaKey[]>> = {
  inventory: (c) => (c === "slabs" ? ["stock", "processing", "sales"] : c === "gallery" ? ["stock", "processing", "blocks", "quarry"] : c === "find" ? [] : ["blocks", "quarry", "processing"]),
  unit: (c) => (c === "jobwork" ? ["jobwork"] : ["blocks", "processing", "jobwork"]),
  market: (c) => (c === "page" ? ["settings"] : c === "leads" ? ["sales"] : ["stock", "sales"]), jobout: () => ["blocks"], stores: () => ["stores"], labour: () => ["labour"], purchases: () => ["blocks", "stock"], sales: () => ["sales"],
  ledgers: () => ["ledgers"], parties: () => ["parties"], tally: () => ["tally"],
};
/** Slab purchases show to whoever keeps the slab stock. Someone who may only look at stock needs Blocks and purchases too. */
export const slabBuys = (can: (a: AreaKey) => Level) => can("stock") === "edit" || (can("stock") !== "none" && can("blocks") !== "none");
const ViewOnly = () => <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-[0.78rem] font-medium text-ink-2"><Eye size={13} />View only</span>;

export const blocksOn = hasBlocks;

function readFirm(key: string): string | null {
  try { return typeof window === "undefined" ? null : localStorage.getItem(key) || null; } catch { return null; }
}

/** The firms this person can switch between, the whole group first. */
function firmItems(firms: Firm[], allowAll: boolean, viewOnly?: (id: string | null) => boolean): FirmItem[] {
  return [...(allowAll ? [{ id: null, name: "All firms", sub: `Group view · ${firms.length} firms` }] : []), ...firms.map((f) => ({ id: f.id, name: f.name, sub: kindLabel(f.kind) }))]
    .map((x) => (viewOnly?.(x.id) ? { ...x, sub: `${x.sub} · view only` } : x));
}

/** One control for the firm: shows where you are working, opens a short list to switch. */
function FirmSwitcher({ firms, firm, onPick, allowAll = true, viewOnly }: { firms: Firm[]; firm: Firm | null; onPick: (id: string | null) => void; allowAll?: boolean; viewOnly?: (id: string | null) => boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const items = firmItems(firms, allowAll, viewOnly);
  const cur = items.find((x) => x.id === (firm?.id ?? null)) ?? items[0];
  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="focusable flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2"><Building2 size={17} /></span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block font-semibold leading-tight">{cur.name}</span>
          <span className="block truncate text-[0.8rem] text-ink-3">{cur.sub}</span>
        </span>
        <ChevronsUpDown size={15} className="shrink-0 text-ink-3" />
      </button>
      {open && (
        <ul role="listbox" aria-label="Switch firm" className="absolute inset-x-0 z-50 mt-1 overflow-hidden rounded-2xl border border-surface-2 bg-ground p-1 shadow-xl">
          {items.map((x) => {
            const on = x.id === cur.id;
            return (
              <li key={x.id ?? "all"} role="option" aria-selected={on}>
                <button type="button" onClick={() => { setOpen(false); if (!on) onPick(x.id); }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors ${on ? "bg-accent-soft" : "hover:bg-surface-2"}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9rem] font-medium leading-snug">{x.name}</span>
                    <span className="block truncate text-[0.78rem] text-ink-3">{x.sub}</span>
                  </span>
                  {on && <Check size={15} className="shrink-0 text-accent" />}
                </button>
                {x.id === null && <div className="mx-3 my-1 border-t border-surface-2" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Pen drive past its package: says what is view only and opens a firm kept in use, or Settings to choose them. */
function PackBanner({ lock, pack, firms, firm, onWork, onSettings }: { lock: PackLock; pack: Pack; firms: Firm[]; firm: Firm | null; onWork: (id: string) => void; onSettings: () => void }) {
  const P = PACKS[pack];
  const kept = firms.filter((f) => lock.active.includes(f.id));
  if (!lock.readOnly) return (
    <div className="no-print mb-5 rounded-2xl bg-warn-soft px-4 py-3 text-[0.9rem] text-warn">
      {P.label} package: working in <b>{firm?.name}</b>. The other firms are view only until a renewal that covers them.
    </div>
  );
  return (
    <div className="no-print mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-neg-soft px-4 py-3 text-[0.9rem]">
      <span className="min-w-[240px] flex-1 text-neg">
        <b>View only{firm ? `: ${firm.name}` : ""}.</b> {lock.over} {kept.length ? `In use under ${P.label}: ${kept.map((f) => f.name).join(", ")}. Pick one of them in the sidebar to work; the rest stay view only until a renewal that covers them.` : lock.firmsMode ? "Choose the firms to keep in use." : "Choose the types of business to keep."}
      </span>
      {kept.length <= 2 && kept.filter((f) => f.id !== firm?.id).map((f) => <button key={f.id} className="btn btn-primary btn-sm" onClick={() => onWork(f.id)}>Work in {f.name}</button>)}
      {!kept.length && <button className="btn btn-primary btn-sm" onClick={onSettings}>Choose in Settings → Package</button>}
    </div>
  );
}
