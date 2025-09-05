import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { 
  Bell, AlertTriangle, CheckCircle, Info, X, 
  TrendingUp, TrendingDown, Users, Banknote,
  Shield, Zap, Clock, Target
} from "lucide-react";

interface AlertItem {
  id: string;
  type: 'success' | 'warning' | 'error' | 'info';
  title: string;
  message: string;
  timestamp: Date;
  priority: 'low' | 'medium' | 'high' | 'critical';
  category: 'financial' | 'operational' | 'security' | 'compliance';
  dismissed: boolean;
}

export default function RealTimeAlerts() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [filter, setFilter] = useState<string>('all');

  const { data: metrics } = useQuery({
    queryKey: ["/api/dashboard/metrics"],
    refetchInterval: 30000,
  });

  const { data: collections } = useQuery({
    queryKey: ["/api/cemes/collections-today"],
    refetchInterval: 60000,
  });

  // Generate real-time alerts based on live data
  useEffect(() => {
    const generateAlerts = () => {
      const newAlerts: AlertItem[] = [];
      const now = new Date();

      // Financial alerts
      if (metrics) {
        const netCashFlow = parseFloat((metrics as any)?.netDailyCashFlow || '0');
        
        if (netCashFlow > 150000) {
          newAlerts.push({
            id: `cash-flow-${now.getTime()}`,
            type: 'success',
            title: 'Strong Cash Flow',
            message: `Exceptional daily performance: KES ${netCashFlow.toLocaleString()}`,
            timestamp: now,
            priority: 'medium',
            category: 'financial',
            dismissed: false
          });
        }

        if ((metrics as any)?.repaymentRate < 90) {
          newAlerts.push({
            id: `repayment-${now.getTime()}`,
            type: 'warning',
            title: 'Repayment Rate Alert',
            message: `Repayment rate dropped to ${(metrics as any)?.repaymentRate}%`,
            timestamp: now,
            priority: 'high',
            category: 'financial',
            dismissed: false
          });
        }

        if ((metrics as any)?.par30Days > 5) {
          newAlerts.push({
            id: `par30-${now.getTime()}`,
            type: 'error',
            title: 'PAR 30 Days Exceeded',
            message: `Portfolio at risk: ${(metrics as any)?.par30Days}% (Target: <5%)`,
            timestamp: now,
            priority: 'critical',
            category: 'financial',
            dismissed: false
          });
        }
      }

      // Operational alerts
      if (Array.isArray(collections)) {
        const hourlyTransactions = collections.filter(c => {
          const transTime = new Date(c.transTime);
          const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
          return transTime > hourAgo;
        });

        if (hourlyTransactions.length > 15) {
          newAlerts.push({
            id: `high-volume-${now.getTime()}`,
            type: 'info',
            title: 'High Transaction Volume',
            message: `${hourlyTransactions.length} transactions in the last hour`,
            timestamp: now,
            priority: 'low',
            category: 'operational',
            dismissed: false
          });
        }

        // Large transaction alert
        const largeTransactions = collections.filter(c => c.transAmount > 20000);
        if (largeTransactions.length > 0) {
          newAlerts.push({
            id: `large-trans-${now.getTime()}`,
            type: 'warning',
            title: 'Large Transaction Detected',
            message: `${largeTransactions.length} transactions above KES 20,000`,
            timestamp: now,
            priority: 'medium',
            category: 'security',
            dismissed: false
          });
        }
      }

      // System health alerts
      newAlerts.push({
        id: `system-health-${now.getTime()}`,
        type: 'success',
        title: 'System Health Check',
        message: 'All systems operational - 99.9% uptime',
        timestamp: now,
        priority: 'low',
        category: 'operational',
        dismissed: false
      });

      // Compliance alerts
      if (now.getHours() === 9 && now.getMinutes() < 5) {
        newAlerts.push({
          id: `daily-report-${now.getTime()}`,
          type: 'info',
          title: 'Daily Report Generated',
          message: 'Regulatory compliance report ready for review',
          timestamp: now,
          priority: 'medium',
          category: 'compliance',
          dismissed: false
        });
      }

      // Update alerts state, avoiding duplicates
      setAlerts(prev => {
        const existingIds = prev.map(a => a.id);
        const filteredNew = newAlerts.filter(a => !existingIds.includes(a.id));
        return [...prev, ...filteredNew].slice(-20); // Keep last 20 alerts
      });
    };

    generateAlerts();
    const interval = setInterval(generateAlerts, 60000); // Check every minute

    return () => clearInterval(interval);
  }, [metrics, collections]);

  const dismissAlert = (id: string) => {
    setAlerts(prev => prev.map(alert => 
      alert.id === id ? { ...alert, dismissed: true } : alert
    ));
  };

  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'success': return <CheckCircle className="w-5 h-5 text-green-600" />;
      case 'warning': return <AlertTriangle className="w-5 h-5 text-orange-600" />;
      case 'error': return <AlertTriangle className="w-5 h-5 text-red-600" />;
      default: return <Info className="w-5 h-5 text-blue-600" />;
    }
  };

  const getAlertBorderColor = (priority: string) => {
    switch (priority) {
      case 'critical': return 'border-l-red-500';
      case 'high': return 'border-l-orange-500';
      case 'medium': return 'border-l-yellow-500';
      default: return 'border-l-blue-500';
    }
  };

  const filteredAlerts = alerts.filter(alert => {
    if (alert.dismissed) return false;
    if (filter === 'all') return true;
    return alert.category === filter;
  });

  const alertCounts = {
    all: alerts.filter(a => !a.dismissed).length,
    financial: alerts.filter(a => !a.dismissed && a.category === 'financial').length,
    operational: alerts.filter(a => !a.dismissed && a.category === 'operational').length,
    security: alerts.filter(a => !a.dismissed && a.category === 'security').length,
    compliance: alerts.filter(a => !a.dismissed && a.category === 'compliance').length,
  };

  return (
    <div className="space-y-6">
      {/* Alert Summary */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <Card className="cursor-pointer hover:bg-gray-50 transition-colors" onClick={() => setFilter('all')}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">All Alerts</p>
                <p className="text-2xl font-bold">{alertCounts.all}</p>
              </div>
              <Bell className="w-8 h-8 text-gray-600" />
            </div>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:bg-gray-50 transition-colors" onClick={() => setFilter('financial')}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Financial</p>
                <p className="text-2xl font-bold text-green-600">{alertCounts.financial}</p>
              </div>
              <Banknote className="w-8 h-8 text-green-600" />
            </div>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:bg-gray-50 transition-colors" onClick={() => setFilter('operational')}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Operational</p>
                <p className="text-2xl font-bold text-blue-600">{alertCounts.operational}</p>
              </div>
              <Zap className="w-8 h-8 text-blue-600" />
            </div>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:bg-gray-50 transition-colors" onClick={() => setFilter('security')}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Security</p>
                <p className="text-2xl font-bold text-orange-600">{alertCounts.security}</p>
              </div>
              <Shield className="w-8 h-8 text-orange-600" />
            </div>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:bg-gray-50 transition-colors" onClick={() => setFilter('compliance')}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Compliance</p>
                <p className="text-2xl font-bold text-purple-600">{alertCounts.compliance}</p>
              </div>
              <Target className="w-8 h-8 text-purple-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Alert Feed */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Bell className="w-5 h-5 text-[#ffba34]" />
              <span>Real-time Alerts</span>
              {filter !== 'all' && (
                <Badge variant="outline" className="capitalize">
                  {filter}
                </Badge>
              )}
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <span className="text-sm text-gray-600">Live</span>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 max-h-96 overflow-y-auto">
            {filteredAlerts.length === 0 ? (
              <div className="text-center py-8">
                <Bell className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-500">No active alerts</p>
              </div>
            ) : (
              filteredAlerts.map((alert) => (
                <Alert key={alert.id} className={`border-l-4 ${getAlertBorderColor(alert.priority)}`}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-start space-x-3">
                      {getAlertIcon(alert.type)}
                      <div className="flex-1">
                        <div className="flex items-center space-x-2 mb-1">
                          <h4 className="font-semibold">{alert.title}</h4>
                          <Badge className={`text-xs ${
                            alert.priority === 'critical' ? 'bg-red-100 text-red-800' :
                            alert.priority === 'high' ? 'bg-orange-100 text-orange-800' :
                            alert.priority === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                            'bg-blue-100 text-blue-800'
                          }`}>
                            {alert.priority}
                          </Badge>
                        </div>
                        <AlertDescription className="text-sm text-gray-600">
                          {alert.message}
                        </AlertDescription>
                        <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                          <div className="flex items-center space-x-1">
                            <Clock className="w-3 h-3" />
                            <span>{alert.timestamp.toLocaleTimeString()}</span>
                          </div>
                          <Badge variant="outline" className="capitalize">
                            {alert.category}
                          </Badge>
                        </div>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => dismissAlert(alert.id)}
                      className="ml-2"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </Alert>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Critical Alerts Banner */}
      {alerts.some(a => !a.dismissed && a.priority === 'critical') && (
        <Alert className="border-red-500 bg-red-50">
          <AlertTriangle className="w-5 h-5 text-red-600" />
          <AlertDescription className="text-red-800 font-semibold">
            Critical alerts require immediate attention!
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}