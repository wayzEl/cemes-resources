import { useEffect } from "react";
import { useRoute } from "wouter";
import { useAuth } from "@/lib/auth";
import Sidebar from "@/components/dashboard/sidebar";
import BranchSelector from "@/components/dashboard/branch-selector";
import ExecutiveOverview from "@/components/dashboard/executive-overview";
import CashFlow from "@/components/dashboard/cash-flow";
import BranchPerformance from "@/components/dashboard/branch-performance";
import InvestorWithdrawals from "@/components/dashboard/investor-withdrawals";
import Communication from "@/components/dashboard/communication";
// import AdvancedAnalytics from "@/components/dashboard/advanced-analytics";
import SmartInsights from "@/components/dashboard/smart-insights";
import DataVisualization from "@/components/dashboard/data-visualization";
// import PerformanceMetrics from "@/components/dashboard/performance-metrics";
import InsightsComponent from "@/components/dashboard/insights";

export default function DashboardPage() {
  const { user } = useAuth();
  const [match, params] = useRoute("/dashboard/:section?");
  const currentSection = params?.section || "executive";

  

  const renderSection = () => {
    switch (currentSection) {
      case "cashflow":
        return <CashFlow />;
      case "branches":
        return <BranchPerformance />;
      case "withdrawals":
        return <InvestorWithdrawals />;
      case "communication":
        return <Communication />;
      case "analytics":
        return <ExecutiveOverview />;
      case "insights":
        return <InsightsComponent />;
      case "visualization":
        return <DataVisualization />;
      case "performance":
        return <ExecutiveOverview />;
      default:
        return <ExecutiveOverview />;
    }
  };

  const getSectionTitle = () => {
    switch (currentSection) {
      case "cashflow":
        return "Cash Flow & Liquidity Tracker";
      case "communication":
        return "Communication Center";
      default:
        return "Digital Micro-Credit Executive Dashboard";
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar currentSection={currentSection} />
      
      <div className="lg:ml-64 min-h-screen">
        {/* Header */}
        <header className="px-4 lg:px-6 py-4 bg-[#f8f9fa]">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <button className="lg:hidden p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors duration-200">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>
            <div className="flex items-center">
              <BranchSelector />
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="p-4 lg:p-6" style={{ backgroundColor: '#F8F9FA' }}>
          {renderSection()}
        </main>
      </div>
    </div>
  );
}
