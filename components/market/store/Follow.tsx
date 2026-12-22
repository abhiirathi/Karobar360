"use client";
import { useFollow } from "../live";
import type { Listing } from "@/lib/market/types";

/** Keeps a part of the page that has no list of its own in step with the stock. */
export default function Follow({ listings, yard, part }: { listings: Listing[]; yard: string; part?: boolean }) {
  useFollow(listings, yard, part);
  return null;
}
