import { Link } from "wouter";
import { useAuth } from "@/lib/auth";
import { Building2, BarChart3, Droplets, MessageCircle, Settings, User, Menu, X, LogOut, ArrowDownCircle, Lightbulb, PieChart, Shield } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import cemesLogo from "@assets/ChatGPT Image Jul 17, 2025, 08_36_55 PM 1_1752774760861.png";

interface SidebarProps {
  currentSection: string;
}

export default function Sidebar({ currentSection }: SidebarProps) {
  const { logout, user } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const navItems = [
    {
      id: "executive",
      label: "Dashboard",
      icon: BarChart3,
      path: "/dashboard/executive",
    },
    {
      id: "cashflow",
      label: "Cash Flow",
      icon: Droplets,
      path: "/dashboard/cashflow",
    },
    {
      id: "branches",
      label: "Branch Performance",
      icon: Building2,
      path: "/dashboard/branches",
    },
    {
      id: "withdrawals",
      label: "Withdrawals",
      icon: ArrowDownCircle,
      path: "/dashboard/withdrawals",
    },
    {
      id: "insights",
      label: "Smart Insights",
      icon: Lightbulb,
      path: "/dashboard/insights",
    },
    {
      id: "visualization",
      label: "Data Visualization",
      icon: PieChart,
      path: "/dashboard/visualization",
    },
    {
      id: "communication",
      label: "Communication",
      icon: MessageCircle,
      path: "/dashboard/communication",
    },
  ];

  const adminItems = [
    {
      id: "admin-opening-balance",
      label: "Opening Balance",
      icon: Shield,
      path: "/admin/opening-balance",
    },
  ];



  return (
    <>
      {/* Mobile Menu Button */}
      <button 
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-white rounded-lg shadow-md border border-gray-200"
        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      >
        {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
      </button>

      {/* Mobile Backdrop */}
      {isMobileMenuOpen && (
        <div 
          className="lg:hidden fixed inset-0 bg-black bg-opacity-50 z-30"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`fixed left-0 top-0 h-full w-64 z-40 transform transition-transform duration-300 ${
        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      }`} style={{ backgroundColor: '#F8F9FA' }}>
        {/* Logo Section */}
        <div className="p-6 border-b" style={{ borderColor: '#E9ECEF' }}>
          <div className="flex items-center justify-center">
            <img 
              src={cemesLogo} 
              alt="CEMES Logo" 
              className="h-8 w-auto object-contain"
            />
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-4 py-6 overflow-y-auto">
          <div className="mb-6">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">GENERAL</p>
            <ul className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentSection === item.id;
                
                return (
                  <li key={item.id}>
                    <Link href={item.path}>
                      <div
                        className={`flex items-center space-x-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-200 ${
                          isActive 
                            ? "bg-gradient-to-r from-[#ffba34] to-orange-500 text-white shadow-md" 
                            : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                        }`}
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        <Icon size={18} />
                        <span>{item.label}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Only show admin section for TestInvestor user */}
          {user?.username === "TestInvestor" && (
            <div className="mb-6">
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">ADMIN</p>
              <ul className="space-y-1">
                {adminItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentSection === item.id;
                  
                  return (
                    <li key={item.id}>
                      <Link href={item.path}>
                        <div
                          className={`flex items-center space-x-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-200 ${
                            isActive 
                              ? "bg-gradient-to-r from-[#ffba34] to-orange-500 text-white shadow-md" 
                              : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                          }`}
                          onClick={() => setIsMobileMenuOpen(false)}
                        >
                          <Icon size={18} />
                          <span>{item.label}</span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}


        </nav>

        {/* User Profile */}
        {user && (
        <div className="mt-auto mb-4 mx-4">
          <div className="bg-white border border-gray-200 rounded-lg p-3">
            <div className="flex items-center space-x-3 mb-3">
              <div className="w-8 h-8 bg-gradient-to-r from-[#ffba34] to-orange-500 rounded-full flex items-center justify-center">
                <User className="text-white" size={16} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">{user?.username || 'User'}</p>
                <p className="text-xs text-gray-500 truncate">{user?.email || 'user@example.com'}</p>
              </div>
            </div>
            <Button
              onClick={logout}
              variant="ghost"
              size="sm"
              className="w-full justify-start text-gray-600 hover:text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut size={14} className="mr-2" />
              Sign Out
            </Button>
          </div>
        </div>
      )}
      </div>
    </>
  );
}
