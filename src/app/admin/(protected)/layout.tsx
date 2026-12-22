import {requireAdminSession} from "@/lib/auth";
import type { ReactNode } from "react";

import { AdminSidebar } from "@/components/admin/admin-sidebar";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user=await requireAdminSession();
  return (
    <div className="admin-shell flex min-h-screen flex-col bg-[#fafafa] text-black lg:flex-row lg:pl-64">
      <AdminSidebar owner={user.role==="admin"}/>
      <main className="admin-content min-w-0 flex-1 overflow-x-auto px-5 py-8 sm:p-10 lg:px-12 lg:py-12"><div className="mx-auto max-w-[1600px]">{children}</div></main>
    </div>
  );
}
