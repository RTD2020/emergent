import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  User, 
  Mail, 
  Calendar,
  CreditCard,
  Wallet,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const ProfilePage = () => {
  const navigate = useNavigate();
  const { user, getAuthHeaders, checkAuth } = useAuth();
  const [subscription, setSubscription] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [subRes, invRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/subscription/status`, {
          headers: getAuthHeaders(),
          credentials: "include"
        }),
        fetch(`${BACKEND_URL}/api/invoices`, {
          headers: getAuthHeaders(),
          credentials: "include"
        })
      ]);

      if (subRes.ok) {
        const subData = await subRes.json();
        setSubscription(subData);
      }

      if (invRes.ok) {
        const invData = await invRes.json();
        setInvoices(invData.invoices || []);
      }
    } catch (error) {
      console.error("Error fetching profile data:", error);
      toast.error("Failed to load profile data");
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "paid":
        return <Badge className="bg-green-500/20 text-green-500 border-green-500/30">Paid</Badge>;
      case "pending":
        return <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/30">Pending</Badge>;
      case "expired":
        return <Badge className="bg-red-500/20 text-red-500 border-red-500/30">Expired</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090B]">
        <Navbar />
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B]">
      <Navbar />
      
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <h1 className="font-heading text-3xl font-bold mb-8" data-testid="profile-title">Profile</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* User Info Card */}
          <Card className="bg-card border-border" data-testid="user-info-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="w-5 h-5 text-primary" />
                Account Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center">
                  {user?.picture ? (
                    <img src={user.picture} alt="" className="w-16 h-16 rounded-full" />
                  ) : (
                    <User className="w-8 h-8 text-primary" />
                  )}
                </div>
                <div>
                  <p className="font-heading text-xl font-bold">{user?.name}</p>
                  <p className="text-muted-foreground text-sm flex items-center gap-1">
                    <Mail className="w-3 h-3" />
                    {user?.email}
                  </p>
                </div>
              </div>
              
              <div className="pt-4 border-t border-border">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Calendar className="w-4 h-4" />
                  Member since {user?.created_at ? format(new Date(user.created_at), "MMMM yyyy") : "N/A"}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Subscription Card */}
          <Card className="bg-card border-border" data-testid="subscription-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-primary" />
                Subscription
              </CardTitle>
            </CardHeader>
            <CardContent>
              {subscription?.is_active ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-green-500" />
                    <span className="text-green-500 font-semibold">Active</span>
                  </div>
                  <div className="p-4 bg-green-500/10 rounded-lg border border-green-500/20">
                    <div className="flex items-center gap-2 mb-2">
                      <Clock className="w-4 h-4 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">Renews on</span>
                    </div>
                    <p className="font-mono text-lg font-bold text-green-400">
                      {subscription?.end_at ? format(new Date(subscription.end_at), "MMMM d, yyyy") : "N/A"}
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    You have full access to all predictions.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <XCircle className="w-5 h-5 text-muted-foreground" />
                    <span className="text-muted-foreground font-semibold">No Active Subscription</span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Subscribe to unlock all predictions with detailed analysis.
                  </p>
                  <Button 
                    onClick={() => navigate("/payment")}
                    className="w-full btn-glow"
                    data-testid="subscribe-btn"
                  >
                    <Wallet className="w-4 h-4 mr-2" />
                    Subscribe Now - €25/week
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Invoice History */}
        <Card className="bg-card border-border mt-6" data-testid="invoices-card">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-primary" />
                Payment History
              </CardTitle>
              <CardDescription>Your recent transactions</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={fetchData}>
              <RefreshCw className="w-4 h-4" />
            </Button>
          </CardHeader>
          <CardContent>
            {invoices.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Wallet className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>No payment history yet</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table w-full">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Amount</th>
                      <th>ETH</th>
                      <th>Status</th>
                      <th>TX Hash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => (
                      <tr key={invoice.invoice_id} data-testid={`invoice-${invoice.invoice_id}`}>
                        <td className="font-mono text-sm">
                          {format(new Date(invoice.created_at), "MMM d, yyyy HH:mm")}
                        </td>
                        <td className="font-mono">€{invoice.amount_eur}</td>
                        <td className="font-mono text-[#627EEA]">
                          {invoice.amount_eth.toFixed(6)} ETH
                        </td>
                        <td>{getStatusBadge(invoice.status)}</td>
                        <td className="font-mono text-xs">
                          {invoice.tx_hash ? (
                            <a 
                              href={`https://etherscan.io/tx/${invoice.tx_hash}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline truncate block max-w-[100px]"
                            >
                              {invoice.tx_hash.slice(0, 10)}...
                            </a>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ProfilePage;
