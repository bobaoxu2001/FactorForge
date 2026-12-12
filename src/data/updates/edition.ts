// Dates and claims are frozen together. Keep these separate from the historical research ledgers.
export const EDITION = "2026-12-12";
export const CLOSE_DATE = "2026-12-11";
export const OFFER_PRICE = 83;
export const UPDATES = [
  {
    ticker: "NVDA",
    href: "/updates/nvidia",
    label: "NVIDIA · Governance",
    headline: "Jensen Huang is back. What remains unresolved?",
    summary: "The board restored Huang as CEO. A subsequent filing identified weaknesses in financial reporting controls.",
    keywords: ["NVDA", "NVIDIA", "Jensen Huang", "resignation", "reinstatement", "CEO", "Colette Kress", "10-Q", "英伟达", "黄仁勋", "离职", "复职", "上任"],
  },
  {
    ticker: "ANT",
    href: "/updates/anthropic",
    label: "Anthropic · IPO",
    headline: "Who is exposed to Anthropic after the IPO?",
    summary: "Follow the $83 offering from the first trade to the scheduled Nasdaq-100 entry. Test the exposure of seven strategic investors.",
    keywords: ["ANT", "Anthropic", "Claude", "Nasdaq-100", "IPO", "listing", "AMZN", "GOOGL", "MSFT", "NVDA", "安索菲克", "上市", "股权"],
  },
] as const;

export const SOURCES = {
  resignation: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000082/nvda-20261111.htm",
  reinstatement: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/nvda-20261122.htm",
  compensation: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000100/nvda-20261207.htm",
  controls: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm",
  earnings: "https://investor.nvidia.com/news/press-release-details/2026/NVIDIA-Announces-Financial-Results-for-Third-Quarter-Fiscal-2027/",
  ipo: "https://www.anthropic.com/news/ipo-close",
  prospectus: "https://www.sec.gov/Archives/edgar/data/2130357/000162828026074944/anthropicpbc-424b4.htm",
  index: "https://www.nasdaq.com/press-release/anthropic-pbc-join-nasdaq-100-indexr-inclusion-coincide-annual-december",
  fed: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm",
  broadcom: "https://www.sec.gov/Archives/edgar/data/1730168/000173016826000089/avgo-11012026x8kxex99.htm",
  oracle: "https://investor.oracle.com/events-and-presentations/event-details/2026/Q2-FY27-Earnings/default.aspx",
} as const;

export const CALENDAR = [
  { date: "2026-12-09", label: "US interest rates", source: SOURCES.fed, publisher: "Federal Reserve",
    fact: "The Fed raised its target range by 25 basis points to 4.00–4.25%.",
    read: "Compare high-growth stocks with QQQ to see how much of the move was shared across the market." },
  { date: "2026-12-09", label: "Broadcom earnings", source: SOURCES.broadcom, publisher: "Broadcom · Exhibit 99.1",
    fact: "Broadcom reported $22.3B of AI semiconductor revenue for fiscal Q4, up 245% year over year.",
    read: "This release overlaps NVIDIA’s filing. The next session reflects both events and wider market moves." },
  { date: "2026-12-14", label: "Oracle earnings", source: SOURCES.oracle, publisher: "Oracle investor relations",
    fact: "Oracle scheduled its fiscal Q2 2027 call for 4 p.m. Central time.",
    read: "Compare new cloud demand with cash spending on capacity and the time required to bring it online." },
  { date: "2026-12-21", label: "ANT joins the Nasdaq-100", source: SOURCES.index, publisher: "Nasdaq",
    fact: "On December 3, Nasdaq scheduled Anthropic’s addition to the index for before the December 21 open.",
    read: "Index funds may adjust their holdings. That change alone says little about customer growth or operating margins." },
] as const;
