// Literature Review Studio button and input classes (all-light theme tokens).

export const btn = {
  primary: 'inline-flex items-center gap-2 rounded-lg bg-purple-accent px-4 py-2 text-[14px] font-medium text-white transition-colors hover:bg-purple-deep disabled:cursor-not-allowed disabled:bg-[#c4b5fd] outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
  secondary: 'inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-[14px] font-medium text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
  // Destructive confirm only (red is reserved for destructive actions). red-600 keeps white text at AA contrast.
  danger: 'inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-[14px] font-medium text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-red-600/40',
  small: 'inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[13px] font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
  link: 'font-medium text-purple-deep underline outline-none hover:text-purple-accent focus-visible:ring-2 focus-visible:ring-purple-accent/40 rounded',
}

export const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[14px] text-slate-900 outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-accent/20'
