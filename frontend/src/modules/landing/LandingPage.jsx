import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Database,
  FileText,
  Layers,
  Lock,
  ReceiptIndianRupee,
  RefreshCw,
  Server,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  UserCheck,
  Users,
  Wallet,
  Wrench,
  LayoutDashboard,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { Footer } from '../../components/ui/Footer';

const CORE_PILLARS = [
  {
    icon: Smartphone,
    title: 'Dual Inventory Engine (IMEI + Quantity)',
    description:
      'Track serialized handsets individually by 15-digit IMEI from purchase import to return, alongside bulk quantity stock and reorder alerts for accessories.',
    tags: ['15-Digit IMEI', 'CSV Bulk Import', 'Stock Valuation'],
  },
  {
    icon: ReceiptIndianRupee,
    title: 'Indian GST Billing & Net Accounting',
    description:
      'Auto-split CGST + SGST vs IGST by party state code, enforce live stock limits at checkout, print A4 PDF invoices, and reconcile split payments.',
    tags: ['CGST / SGST / IGST', 'A4 PDF Invoices', 'Party Ledgers'],
  },
  {
    icon: Wrench,
    title: 'Warranty Lookup & Repair Desk',
    description:
      'Verify warranty coverage by sold IMEI, manage repair job cards, automatically apply ₹0 charges on covered warranty claims, and sync repair profit.',
    tags: ['IMEI Warranty Check', '₹0 Covered Repairs', 'Service Profit Sync'],
  },
  {
    icon: Lock,
    title: 'Multi-Tenant & DB-Enforced RBAC',
    description:
      'Separate Platform Super Admin governance from store workspaces with tenant module entitlements, custom CRUD role matrices, and 403 route guards.',
    tags: ['Super Admin Portal', 'CRUD Role Matrix', '403 Route Guards'],
  },
];

const HERO_PREVIEW_TABS = [
  {
    key: 'billing',
    label: 'POS Billing',
    docId: 'ST/26-27/042',
    status: 'Paid',
    statusTone: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
    headline: 'Counter GST Invoice & IMEI Binding',
    rows: [
      { label: 'Device SKU', value: 'iPhone 16 · 128GB Black', mono: false },
      { label: 'Bound IMEI', value: '359128044880660', mono: true },
      { label: 'Tax Split', value: 'CGST 9% + SGST 9% (Intra-State)', mono: false },
      { label: 'Settlement', value: 'UPI + Cash Split Allocated', mono: false },
    ],
    footerNote: 'Stock & customer ledger updated atomically on confirm',
  },
  {
    key: 'inventory',
    label: 'IMEI Registry',
    docId: 'PO/26-27/018',
    status: 'In Stock',
    statusTone: 'bg-blue-500/15 text-blue-300 border-blue-400/25',
    headline: 'Serial Lifecycle & Bulk Purchase Inward',
    rows: [
      { label: 'Bulk Import', value: 'CSV / Text IMEI Validation (15 digits)', mono: false },
      { label: 'Lifecycle States', value: 'in_stock · sold · in_service · returned', mono: true },
      { label: 'Stock Guard', value: 'Prevents overselling past available stock', mono: false },
      { label: 'Returns', value: 'Credit & Debit Notes reverse stock + GST', mono: false },
    ],
    footerNote: 'Trace every unit between distributor, counter, and service',
  },
  {
    key: 'service',
    label: 'Warranty Desk',
    docId: 'JOB/26-27/011',
    status: 'Diagnosing',
    statusTone: 'bg-sky-500/15 text-sky-300 border-sky-400/25',
    headline: 'IMEI Warranty Lookup & Service Job Card',
    rows: [
      { label: 'Warranty Check', value: 'Matches sold invoice & warranty expiry', mono: false },
      { label: 'Under Warranty', value: 'Final customer repair charge auto-set ₹0', mono: false },
      { label: 'IMEI Status', value: 'Syncs warranty_hold -> sold on delivery', mono: true },
      { label: 'Paid Repairs', value: 'Rolls repair profit into Dashboard Net Sales', mono: false },
    ],
    footerNote: 'Tracks technician, parts cost, and delivery status end-to-end',
  },
  {
    key: 'rbac',
    label: 'Access Control',
    docId: 'role:sales_exec',
    status: 'Enforced',
    statusTone: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
    headline: 'Tenant Entitlements & CRUD Role Permissions',
    rows: [
      { label: 'Platform Scope', value: 'Super Admin toggles tenant modules & status', mono: false },
      { label: 'Role Matrix', value: 'Custom Create / Read / Update / Delete rules', mono: false },
      { label: 'API Middleware', value: 'authorize("sales:create") + tenantId guard', mono: true },
      { label: 'UI Protection', value: 'Module-hidden nav + HTTP 403 route page', mono: false },
    ],
    footerNote: 'Zero unauthorized module leakage across API and browser routes',
  },
];

const ERP_MODULES = [
  {
    key: 'dashboard',
    category: 'analytics',
    categoryLabel: 'Analytics',
    title: 'Dashboard Overview',
    icon: LayoutDashboard,
    summary: 'Real-time net sales, purchases, profit, GST liability, monthly trends, and reorder alerts.',
    highlights: ['Net KPIs', 'Monthly Trend', 'Low-Stock Alerts'],
  },
  {
    key: 'master_data',
    category: 'operations',
    categoryLabel: 'Operations',
    title: 'Master Data Directory',
    icon: Database,
    summary: 'Manage brands, HSN/GST categories, SKU variants, opening stock, customers, and suppliers.',
    highlights: ['Brands & HSN', 'IMEI/Qty SKUs', '10-Digit Party Info'],
  },
  {
    key: 'purchases',
    category: 'operations',
    categoryLabel: 'Operations',
    title: 'Purchase Management',
    icon: ShoppingBag,
    summary: 'Supplier bills with bulk CSV IMEI import/export, supplier settlements, and debit-note returns.',
    highlights: ['CSV IMEI Import', 'Supplier Payables', 'Debit Notes'],
  },
  {
    key: 'inventory',
    category: 'operations',
    categoryLabel: 'Operations',
    title: 'Inventory & IMEI Registry',
    icon: Boxes,
    summary: 'Live SKU valuation, 15-digit serial status registry, low-stock alerts, and stock adjustments.',
    highlights: ['Stock Valuation', 'Serial Lookup', 'Adjustment Logs'],
  },
  {
    key: 'sales',
    category: 'operations',
    categoryLabel: 'Operations',
    title: 'Sales & POS Billing',
    icon: ReceiptIndianRupee,
    summary: 'Fast billing cart, IMEI picker, line discounts, A4 PDF GST invoices, credit notes, and refunds.',
    highlights: ['Counter POS', 'A4 PDF Invoices', 'Return Refunds'],
  },
  {
    key: 'warranty',
    category: 'operations',
    categoryLabel: 'Operations',
    title: 'Warranty & Service',
    icon: ShieldCheck,
    summary: 'IMEI warranty check, technician job cards, status workflow, and under-warranty claim handling.',
    highlights: ['IMEI Lookup', 'Job Lifecycle', 'Repair Profit'],
  },
  {
    key: 'accounts',
    category: 'finance',
    categoryLabel: 'Finance',
    title: 'Accounts & Payments',
    icon: Wallet,
    summary: 'Customer receipts & refunds, supplier payments, invoice allocations, expenses, and party ledgers.',
    highlights: ['Invoice Allocations', 'Expense Ledger', 'Refund Tracking'],
  },
  {
    key: 'reports',
    category: 'analytics',
    categoryLabel: 'Analytics',
    title: 'Reports & Analytics',
    icon: BarChart3,
    summary: 'Sales register, Output vs Input GST summary, Profit & Loss, inventory valuation, and CSV export.',
    highlights: ['GST Summary', 'Profit & Loss', 'CSV Exports'],
  },
  {
    key: 'staff',
    category: 'admin',
    categoryLabel: 'RBAC & Admin',
    title: 'User & Staff RBAC',
    icon: Users,
    summary: 'Staff accounts, dynamic role builder, and strict CRUD permission matrices scoped to tenant modules.',
    highlights: ['Custom Roles', 'CRUD Checkboxes', 'Designation Sync'],
  },
  {
    key: 'settings',
    category: 'admin',
    categoryLabel: 'RBAC & Admin',
    title: 'Settings & Configuration',
    icon: Settings,
    summary: 'Store identity, GSTIN, state code, invoice numbering prefix, terms, and JSON backup utilities.',
    highlights: ['GSTIN & Prefix', 'Store Preferences', 'JSON Backup'],
  },
  {
    key: 'super_admin',
    category: 'admin',
    categoryLabel: 'Platform',
    title: 'Super Admin Portal',
    icon: Building2,
    summary: 'Platform-level dashboard to onboard tenants, suspend/activate stores, and manage module access.',
    highlights: ['Tenant Onboarding', 'Module Toggles', 'Credential Control'],
  },
  {
    key: 'profile',
    category: 'admin',
    categoryLabel: 'Account',
    title: 'Self-Service Profile',
    icon: UserCheck,
    summary: 'Update personal contact profile and credentials independently within Store or Super Admin scopes.',
    highlights: ['Contact Details', 'Password Change', 'Scope Isolation'],
  },
];

const MODULE_FILTERS = [
  { key: 'all', label: 'All Modules', count: ERP_MODULES.length },
  { key: 'operations', label: 'Store Operations', count: ERP_MODULES.filter((m) => m.category === 'operations').length },
  { key: 'finance', label: 'Finance', count: ERP_MODULES.filter((m) => m.category === 'finance').length },
  { key: 'analytics', label: 'Analytics & Reports', count: ERP_MODULES.filter((m) => m.category === 'analytics').length },
  { key: 'admin', label: 'RBAC & Platform', count: ERP_MODULES.filter((m) => m.category === 'admin').length },
];

const WORKFLOW_TABS = [
  {
    key: 'inward',
    shortNum: '01',
    label: 'Purchase & IMEI Inward',
    title: 'From Distributor Purchase Bill to Tracked Stock',
    subtitle: 'Structured procurement with bulk serial validation and supplier debit notes.',
    steps: [
      {
        step: '01',
        title: 'Catalog & Supplier Setup',
        detail: 'Select or add suppliers, brands, categories, and SKU tracking mode (IMEI or Quantity) inline.',
      },
      {
        step: '02',
        title: 'Bill Entry & Bulk IMEI Import',
        detail: 'Import 15-digit IMEIs from CSV/file upload or enter manually with duplicate and tenant validation.',
      },
      {
        step: '03',
        title: 'Atomic Stock & Ledger Posting',
        detail: 'Confirming a purchase posts stock movements, input GST credits, and supplier payable balances.',
      },
      {
        step: '04',
        title: 'Payments & Debit Notes',
        detail: 'Pay distributors directly, process purchase returns, and record supplier refund settlements.',
      },
    ],
  },
  {
    key: 'billing',
    shortNum: '02',
    label: 'POS & GST Billing',
    title: 'Fast Retail Counter Checkout with Tax Precision',
    subtitle: 'Enforces real-time available stock, serial numbers, and GST breakdown.',
    steps: [
      {
        step: '01',
        title: 'Customer & State Detection',
        detail: 'Pick walk-in or registered B2B customers to determine Intra-State (CGST+SGST) or Inter-State (IGST).',
      },
      {
        step: '02',
        title: 'IMEI Selection & Stock Guard',
        detail: 'Bind exact in-stock IMEIs for handsets and cap accessory quantities at remaining inventory.',
      },
      {
        step: '03',
        title: 'Partial / Full Payment Allocation',
        detail: 'Record Cash, UPI, Card, or Bank Transfer collections linked cleanly to invoices or customer dues.',
      },
      {
        step: '04',
        title: 'A4 Tax Invoice & PDF Print',
        detail: 'Generate GST-compliant A4 invoices with HSN summaries, terms, and instant print or PDF export.',
      },
    ],
  },
  {
    key: 'warranty',
    shortNum: '03',
    label: 'Warranty & Service',
    title: 'Integrated IMEI Warranty Verification & Repair Desk',
    subtitle: 'Connects post-sale support directly with inventory history and profit metrics.',
    steps: [
      {
        step: '01',
        title: '15-Digit IMEI Lookup',
        detail: 'Verify sold invoice date, customer details, and active manufacturer or store warranty coverage.',
      },
      {
        step: '02',
        title: 'Service Job & Technician Dispatch',
        detail: 'Create job cards (JOB/26-27/...), assign technicians, and move devices through clear status stages.',
      },
      {
        step: '03',
        title: 'Warranty Coverage Enforcement',
        detail: 'Automatically set final repair charge to ₹0 for covered under-warranty jobs and sync device status.',
      },
      {
        step: '04',
        title: 'Repair Revenue & Profit Tracking',
        detail: 'Completed paid service jobs flow into Net Sales, Dashboard metrics, and Customer Payment ledgers.',
      },
    ],
  },
  {
    key: 'returns',
    shortNum: '04',
    label: 'Returns & Net Ledgers',
    title: 'Accurate Credit Notes, Refunds & Net Reporting',
    subtitle: 'Balances inventory, GST liabilities, and cash flows when items return.',
    steps: [
      {
        step: '01',
        title: 'Sales Return / Credit Note',
        detail: 'Select returned IMEIs or quantities from confirmed invoices to reverse stock and output GST.',
      },
      {
        step: '02',
        title: 'Immediate or Deferred Refund',
        detail: 'Issue an immediate refund voucher at return time or track customer refundable balances for later payout.',
      },
      {
        step: '03',
        title: 'Party Ledger Reconciliation',
        detail: 'Audit every invoice, payment, allocation, and return entry chronologically per customer or supplier.',
      },
      {
        step: '04',
        title: 'Net Dashboard & Reports',
        detail: 'Dashboard KPIs, daily billing, monthly trends, and category revenue automatically deduct returns.',
      },
    ],
  },
];

const TECH_STACK = [
  {
    group: 'Frontend Client',
    subtitle: 'Responsive SPA & A4 PDF Output',
    icon: Layers,
    items: [
      'React 19 + React Router 7 protected routes',
      'Vite build pipeline + Tailwind CSS 4 tokens',
      'Recharts revenue, purchase & category charts',
      'jsPDF + AutoTable for A4 GST tax invoices',
      'Mobile-first drawers, tables & 403 route guards',
    ],
  },
  {
    group: 'Backend REST API',
    subtitle: 'Express + MongoDB Persistence',
    icon: Server,
    items: [
      'Node.js + Express REST API architecture',
      '29 Mongoose models including stock movements',
      'Express Validator payloads & Helmet headers',
      'Server-side GST, return & net profit engines',
      'Jest + Supertest integration test coverage',
    ],
  },
  {
    group: 'Multi-Tenant RBAC',
    subtitle: 'Strict Scope & Role Isolation',
    icon: Cpu,
    items: [
      'JWT authentication + bcrypt password hashing',
      'Cross-tenant access prevention middleware',
      'Platform Super Admin tenant & module toggles',
      'Granular resource:action permission checks',
      'Store-wide audit log trail for sensitive actions',
    ],
  },
];

export function LandingPage() {
  const { currentUser, defaultTenantPath, backendHealth, checkBackendHealth } = useERP();
  const [moduleFilter, setModuleFilter] = useState('all');
  const [activeWorkflowKey, setActiveWorkflowKey] = useState('inward');
  const [previewKey, setPreviewKey] = useState('billing');

  const workspacePath = currentUser
    ? currentUser.isPlatformSuperAdmin
      ? '/sa/dashboard'
      : defaultTenantPath || '/profile'
    : '/login';

  const filteredModules =
    moduleFilter === 'all'
      ? ERP_MODULES
      : ERP_MODULES.filter((mod) => mod.category === moduleFilter);

  const activeWorkflow =
    WORKFLOW_TABS.find((wf) => wf.key === activeWorkflowKey) || WORKFLOW_TABS[0];

  const activePreview =
    HERO_PREVIEW_TABS.find((tab) => tab.key === previewKey) || HERO_PREVIEW_TABS[0];

  return (
    <div className="min-h-dvh w-full bg-[#F8FAFC] text-[#0F172A] flex flex-col overflow-x-clip">
      {/* Sticky Public Navbar */}
      <header className="sticky top-0 z-40 h-[64px] bg-white/95 backdrop-blur-xs border-b border-slate-200/90">
        <div className="max-w-[1280px] h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <a href="#top" className="shrink-0 focus-visible:outline-none rounded-lg">
            <BrandLogo />
          </a>

          <nav aria-label="Landing page sections" className="hidden md:flex items-center gap-6 text-[13.5px] font-medium text-slate-600">
            <a href="#overview" className="hover:text-[#0F172A] transition-colors">
              Project Overview
            </a>
            <a href="#modules" className="hover:text-[#0F172A] transition-colors">
              Modules
            </a>
            <a href="#workflows" className="hover:text-[#0F172A] transition-colors">
              Workflows
            </a>
            <a href="#architecture" className="hover:text-[#0F172A] transition-colors">
              Architecture
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={checkBackendHealth}
              title="Re-check backend API health"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  backendHealth === 'online'
                    ? 'bg-emerald-500'
                    : backendHealth === 'offline'
                      ? 'bg-red-500'
                      : 'bg-amber-500 animate-pulse'
                }`}
              />
              <span>
                {backendHealth === 'online'
                  ? 'API Connected'
                  : backendHealth === 'offline'
                    ? 'API Offline'
                    : 'Checking API'}
              </span>
            </button>

            <Link
              to={workspacePath}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] shadow-2xs transition-colors whitespace-nowrap"
            >
              <span>{currentUser ? 'Open Workspace' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section
        id="top"
        className="scroll-mt-24 relative bg-[#0F172A] text-white overflow-hidden border-b border-slate-800"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #94A3B8 1px, transparent 1px), linear-gradient(to bottom, #94A3B8 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 w-[440px] h-[440px] rounded-full bg-[#2563EB]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-24 w-[380px] h-[380px] rounded-full bg-blue-500/10 blur-3xl"
        />

        <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Hero Left Copy */}
            <div className="lg:col-span-6 erp-page-enter">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/25 text-blue-300 text-[12px] font-semibold tracking-wide">
                Mobile Retail &amp; Service Center ERP Platform
              </div>

              <h1 className="mt-4 text-[28px] sm:text-[36px] lg:text-[42px] font-bold tracking-tight leading-[1.13] text-white text-balance">
                Unified GST billing, IMEI inventory &amp; repair operations built for mobile stores.
              </h1>

              <p className="mt-4 text-[14.5px] sm:text-[15.5px] text-slate-300 leading-relaxed max-w-xl">
                <strong className="font-semibold text-white">SmartTech Mobile ERP</strong> is a full-stack retail operations platform built on React, Express, and MongoDB—combining purchase bills, 15-digit IMEI tracking, counter POS invoicing, warranty jobs, returns, party ledgers, and DB-enforced RBAC.
              </p>

              <div className="mt-7 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                <Link
                  to={workspacePath}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-[14px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] shadow-sm shadow-blue-600/25 transition-colors whitespace-nowrap"
                >
                  <span>{currentUser ? 'Go to Dashboard' : 'Launch Store Portal'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>

                <a
                  href="#modules"
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-[14px] font-semibold text-slate-200 bg-white/[0.06] border border-white/15 hover:bg-white/[0.1] hover:text-white transition-colors whitespace-nowrap"
                >
                  Explore 12 Modules
                </a>
              </div>

              <div className="mt-8 pt-6 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <div className="text-[19px] sm:text-[21px] font-bold text-white tabular-nums">12 Modules</div>
                  <div className="text-[12px] text-slate-400 mt-0.5">Store &amp; Admin UI</div>
                </div>
                <div>
                  <div className="text-[19px] sm:text-[21px] font-bold text-white tabular-nums">29 Models</div>
                  <div className="text-[12px] text-slate-400 mt-0.5">MongoDB Schema</div>
                </div>
                <div>
                  <div className="text-[19px] sm:text-[21px] font-bold text-white font-mono">15-Digit</div>
                  <div className="text-[12px] text-slate-400 mt-0.5">IMEI Traceability</div>
                </div>
                <div>
                  <div className="text-[19px] sm:text-[21px] font-bold text-white">Strict RBAC</div>
                  <div className="text-[12px] text-slate-400 mt-0.5">DB + Route Guards</div>
                </div>
              </div>
            </div>

            {/* Hero Right Interactive System Preview Window */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-slate-900/95 border border-white/12 shadow-2xl overflow-hidden">
                {/* Browser / Workspace Chrome */}
                <div className="px-4 py-3 bg-slate-950/60 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-700" aria-hidden="true" />
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-700" aria-hidden="true" />
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-700" aria-hidden="true" />
                    <span className="ml-2 font-mono text-[11.5px] text-slate-400">
                      SmartTech ERP · Interactive System Preview
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-400/25 font-mono text-[11px] text-blue-300">
                    Express + MongoDB
                  </span>
                </div>

                {/* Preview Switcher Tabs */}
                <div className="px-4 pt-3 border-b border-white/10 flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {HERO_PREVIEW_TABS.map((tab) => {
                    const active = tab.key === previewKey;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setPreviewKey(tab.key)}
                        className={`px-3 py-2 text-[12.5px] font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#3B82F6] text-white'
                            : 'border-transparent text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Preview Content Body */}
                <div className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-[12px] text-blue-300">{activePreview.docId}</div>
                      <h2 className="text-[15.5px] font-semibold text-white mt-0.5">
                        {activePreview.headline}
                      </h2>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11.5px] font-semibold ${activePreview.statusTone}`}
                    >
                      {activePreview.status}
                    </span>
                  </div>

                  <div className="mt-4 divide-y divide-white/10 rounded-xl bg-white/[0.03] border border-white/10">
                    {activePreview.rows.map((row) => (
                      <div
                        key={row.label}
                        className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
                      >
                        <span className="text-[12px] font-medium text-slate-400 shrink-0">
                          {row.label}
                        </span>
                        <span
                          className={`text-[12.5px] sm:text-right break-words ${
                            row.mono ? 'font-mono text-emerald-300' : 'text-slate-100 font-medium'
                          }`}
                        >
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3.5 flex items-center gap-2 text-[12px] text-slate-400">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{activePreview.footerNote}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Project Explanation (Balanced Header + Guarantees + 2x2 Pillar Grid) */}
      <section id="overview" className="scroll-mt-16 py-12 sm:py-14">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <div className="lg:col-span-7">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#2563EB]">
                About The Project
              </div>
              <h2 className="mt-1.5 text-[23px] sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
                Engineered around real mobile retail store mechanics
              </h2>
              <p className="mt-2.5 text-[14.5px] text-slate-600 leading-relaxed max-w-2xl">
                Standard billing tools treat every SKU as a simple quantity count. Mobile counters need 15-digit IMEI traceability alongside bulk accessories, Indian GST rules, credit collections, distributor debit notes, and repair warranty tracking.
              </p>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-2xs">
              <div className="text-[11.5px] font-semibold uppercase tracking-wider text-slate-500">
                Core Operational Guarantees
              </div>
              <ul className="mt-3 space-y-2 text-[13px] text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Prevents overselling past live IMEIs or remaining quantity stock</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Dashboard &amp; GST reports automatically deduct returns</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Store accounts &amp; Platform Super Admin remain strictly isolated</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            {CORE_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-2xs hover:border-slate-300 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
                        <Icon className="w-4.5 h-4.5" />
                      </div>
                      <h3 className="text-[15.5px] font-semibold text-slate-900 leading-snug">
                        {pillar.title}
                      </h3>
                    </div>
                    <p className="mt-2.5 text-[13.5px] text-slate-600 leading-relaxed">
                      {pillar.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
                    {pillar.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11.5px] font-medium"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3: Complete Modules Suite (Clean Single-Row Underline Tabs + Balanced Cards) */}
      <section id="modules" className="scroll-mt-24 py-12 sm:py-16 bg-white border-y border-slate-200/90">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <div className="text-[12px] font-semibold uppercase tracking-wider text-[#2563EB]">
              ERP Suite Coverage
            </div>
            <h2 className="mt-1.5 text-[23px] sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
              12 integrated store &amp; administration modules
            </h2>
            <p className="mt-2 text-[14px] text-slate-600 leading-relaxed">
              Every module adapts dynamically to tenant entitlements and database-enforced user permissions.
            </p>
          </div>

          {/* Dedicated Single-Row Tab Bar (Matches PageHeader.jsx) */}
          <div className="mt-6 border-b border-slate-200 flex items-center gap-1 overflow-x-auto no-scrollbar -mx-1 px-1">
            {MODULE_FILTERS.map((filter) => {
              const active = moduleFilter === filter.key;
              return (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setModuleFilter(filter.key)}
                  className={`min-h-[42px] px-3.5 sm:px-4 py-2 text-[13.5px] font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
                    active
                      ? 'border-[#2563EB] text-[#2563EB]'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  <span>{filter.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                      active ? 'bg-blue-50 text-[#2563EB]' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {filter.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.key}
                  className="bg-[#F8FAFC] border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between hover:bg-white hover:border-slate-300 hover:shadow-xs transition-all"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-[#2563EB] flex items-center justify-center shrink-0">
                          <Icon className="w-4.5 h-4.5" />
                        </div>
                        <h3 className="text-[15.5px] font-semibold text-slate-900 leading-snug">
                          {mod.title}
                        </h3>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-white border border-slate-200/90 text-[11px] font-semibold text-slate-500">
                        {mod.categoryLabel}
                      </span>
                    </div>

                    <p className="mt-3 text-[13px] text-slate-600 leading-relaxed">{mod.summary}</p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200/70 flex flex-wrap gap-1.5">
                    {mod.highlights.map((chip) => (
                      <span
                        key={chip}
                        className="px-2 py-0.5 rounded-md bg-white border border-slate-200/80 text-[11.5px] font-medium text-slate-600"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 4: Connected Workflows */}
      <section id="workflows" className="scroll-mt-24 py-12 sm:py-16">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#2563EB]">
                Operational Walkthrough
              </div>
              <h2 className="mt-1.5 text-[23px] sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
                How transactions flow across inventory, billing &amp; ledgers
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 self-start md:self-auto px-3 py-1 rounded-full bg-blue-50 border border-blue-100 text-[#2563EB] text-[12px] font-semibold shrink-0">
              <RefreshCw className="w-3.5 h-3.5" />
              Live DB Synchronized
            </span>
          </div>

          {/* Workflow Selector Pills (Consistent Primary Palette) */}
          <div className="mt-6 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {WORKFLOW_TABS.map((wf) => {
              const active = wf.key === activeWorkflowKey;
              return (
                <button
                  key={wf.key}
                  type="button"
                  onClick={() => setActiveWorkflowKey(wf.key)}
                  className={`min-h-[40px] px-3.5 sm:px-4 py-2 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer inline-flex items-center gap-2 ${
                    active
                      ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <span
                    className={`font-mono text-[11px] ${
                      active ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {wf.shortNum}
                  </span>
                  <span>{wf.label}</span>
                </button>
              );
            })}
          </div>

          {/* Connected Step Cards */}
          <div className="mt-5 bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-7 shadow-2xs">
            <div className="pb-5 border-b border-slate-100">
              <h3 className="text-[18px] sm:text-[20px] font-bold text-slate-900">{activeWorkflow.title}</h3>
              <p className="text-[13.5px] text-slate-500 mt-1">{activeWorkflow.subtitle}</p>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {activeWorkflow.steps.map((item, index) => (
                <div key={item.step} className="relative flex flex-col">
                  <div className="h-full rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-4 flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-blue-50 border border-blue-100 font-mono text-[11.5px] font-bold text-[#2563EB]">
                        STEP {item.step}
                      </span>
                      {index < activeWorkflow.steps.length - 1 && (
                        <ChevronRight className="hidden lg:block w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <h4 className="mt-3 text-[14.5px] font-semibold text-slate-900">{item.title}</h4>
                    <p className="mt-1.5 text-[13px] text-slate-600 leading-relaxed">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Architecture, Tech Stack & Bottom CTA */}
      <section id="architecture" className="scroll-mt-24 py-12 sm:py-16 bg-white border-t border-slate-200/90">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <div className="text-[12px] font-semibold uppercase tracking-wider text-[#2563EB]">
              Engineering &amp; Architecture
            </div>
            <h2 className="mt-1.5 text-[23px] sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
              Built for production reliability, clean audits &amp; strict isolation
            </h2>
            <p className="mt-2 text-[14px] text-slate-600 leading-relaxed">
              Full-stack JavaScript architecture separating tenant-scoped store operations from platform administration.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-3 gap-5">
            {TECH_STACK.map((stack) => {
              const Icon = stack.icon;
              return (
                <div
                  key={stack.group}
                  className="bg-[#F8FAFC] border border-slate-200/90 rounded-xl p-5 sm:p-6"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#0F172A] text-white flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-[15.5px] font-semibold text-slate-900">{stack.group}</h3>
                      <div className="text-[12px] text-slate-500">{stack.subtitle}</div>
                    </div>
                  </div>

                  <ul className="mt-4 pt-4 border-t border-slate-200/70 space-y-2.5">
                    {stack.items.map((entry) => (
                      <li key={entry} className="flex items-start gap-2.5 text-[13.5px] text-slate-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{entry}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          {/* Bottom Workspace CTA */}
          <div className="mt-10 rounded-2xl bg-[#0F172A] text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 border border-slate-800">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 text-[12px] font-semibold text-blue-300">
                <FileText className="w-4 h-4" />
                Single Sign-In Portal for Store Staff &amp; Platform Admins
              </div>
              <h3 className="mt-2 text-[20px] sm:text-[24px] font-bold tracking-tight">
                {currentUser
                  ? `Signed in as ${currentUser.name || currentUser.email} (${currentUser.role})`
                  : 'Ready to open your SmartTech Mobile ERP workspace?'}
              </h3>
              <p className="mt-1.5 text-[13.5px] sm:text-[14px] text-slate-300 leading-relaxed">
                {currentUser
                  ? 'Continue directly to your permitted ERP modules or Super Admin console.'
                  : 'Sign in with your store owner, staff, or Super Admin account to manage live billing, IMEI stock, repairs, and financial ledgers.'}
              </p>
            </div>

            <div className="shrink-0">
              <Link
                to={workspacePath}
                className="min-h-[44px] w-full md:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-[14px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] shadow-sm transition-colors whitespace-nowrap"
              >
                <span>{currentUser ? 'Return to Workspace' : 'Sign In to ERP'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
