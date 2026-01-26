import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  Settings, 
  Users, 
  Wallet, 
  CreditCard,
  Loader2,
  Save,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertCircle
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const AdminPage = () => {
  const { getAuthHeaders } = useAuth();
  const [settings, setSettings] = useState({ eth_address: "", weekly_price_eur: 25 });
  const [users, setUsers] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchAllData();
  }, []);

  const fetchAllData = async () => {
    setLoading(true);
    try {
      const headers = { ...getAuthHeaders() };
      
      const [settingsRes, usersRes, invoicesRes, subsRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/admin/settings`, { headers, credentials: "include" }),
        fetch(`${BACKEND_URL}/api/admin/users`, { headers, credentials: "include" }),
        fetch(`${BACKEND_URL}/api/admin/invoices`, { headers, credentials: "include" }),
        fetch(`${BACKEND_URL}/api/admin/subscriptions`, { headers, credentials: "include" })
      ]);

      if (settingsRes.ok) {
        const data = await settingsRes.json();
        setSettings(data);
      }
      if (usersRes.ok) {
        const data = await usersRes.json();
        setUsers(data.users || []);
      }
      if (invoicesRes.ok) {
        const data = await invoicesRes.json();
        setInvoices(data.invoices || []);
      }
      if (subsRes.ok) {
        const data = await subsRes.json();
        setSubscriptions(data.subscriptions || []);
      }
    } catch (error) {
      console.error("Error fetching admin data:", error);
      toast.error("Failed to load admin data");
    } finally {
      setLoading(false);
    }
  };

  const saveSettings = async () => {
    // Validate ETH address
    if (!settings.eth_address.startsWith("0x") || settings.eth_address.length !== 42) {
      toast.error("Invalid ETH address format. Must be 42 characters starting with 0x");
      return;
    }

    if (settings.weekly_price_eur < 1) {
      toast.error("Price must be at least €1");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/admin/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders()
        },
        credentials: "include",
        body: JSON.stringify({
          eth_address: settings.eth_address,
          weekly_price_eur: settings.weekly_price_eur
        })
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || "Failed to save settings");
      }

      toast.success("Settings saved successfully");
    } catch (error) {
      console.error("Error saving settings:", error);
      toast.error(error.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "paid":
      case "active":
        return <Badge className="bg-green-500/20 text-green-500 border-green-500/30">
          <CheckCircle2 className="w-3 h-3 mr-1" />{status}
        </Badge>;
      case "pending":
        return <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/30">
          <AlertCircle className="w-3 h-3 mr-1" />{status}
        </Badge>;
      case "expired":
      case "none":
        return <Badge className="bg-red-500/20 text-red-500 border-red-500/30">
          <XCircle className="w-3 h-3 mr-1" />{status}
        </Badge>;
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
      
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="font-heading text-3xl font-bold" data-testid="admin-title">Admin Portal</h1>
            <p className="text-muted-foreground">Manage settings, users, and payments</p>
          </div>
          <Button variant="outline" onClick={fetchAllData}>
            <RefreshCw className="w-4 h-4 mr-2" />
            Refresh
          </Button>
        </div>

        <Tabs defaultValue="settings" className="space-y-6">
          <TabsList className="bg-card border border-border">
            <TabsTrigger value="settings" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Settings className="w-4 h-4 mr-2" />
              Settings
            </TabsTrigger>
            <TabsTrigger value="users" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Users className="w-4 h-4 mr-2" />
              Users ({users.length})
            </TabsTrigger>
            <TabsTrigger value="invoices" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Wallet className="w-4 h-4 mr-2" />
              Invoices ({invoices.length})
            </TabsTrigger>
            <TabsTrigger value="subscriptions" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <CreditCard className="w-4 h-4 mr-2" />
              Subscriptions ({subscriptions.length})
            </TabsTrigger>
          </TabsList>

          {/* Settings Tab */}
          <TabsContent value="settings">
            <Card className="bg-card border-border" data-testid="settings-card">
              <CardHeader>
                <CardTitle>Payment Settings</CardTitle>
                <CardDescription>Configure ETH receiving address and pricing</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="ethAddress">ETH Receiving Address</Label>
                  <Input
                    id="ethAddress"
                    value={settings.eth_address}
                    onChange={(e) => setSettings({ ...settings, eth_address: e.target.value })}
                    placeholder="0x..."
                    className="font-mono h-11 bg-background border-border"
                    data-testid="eth-address-input"
                  />
                  <p className="text-xs text-muted-foreground">
                    Must be a valid Ethereum address (42 characters, starting with 0x)
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="price">Weekly Price (EUR)</Label>
                  <Input
                    id="price"
                    type="number"
                    min="1"
                    value={settings.weekly_price_eur}
                    onChange={(e) => setSettings({ ...settings, weekly_price_eur: parseFloat(e.target.value) || 25 })}
                    className="font-mono h-11 bg-background border-border w-32"
                    data-testid="price-input"
                  />
                </div>

                <Button 
                  onClick={saveSettings}
                  disabled={saving}
                  className="btn-glow"
                  data-testid="save-settings-btn"
                >
                  {saving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-4 w-4" />
                      Save Settings
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Users Tab */}
          <TabsContent value="users">
            <Card className="bg-card border-border" data-testid="users-card">
              <CardHeader>
                <CardTitle>Users</CardTitle>
                <CardDescription>All registered users</CardDescription>
              </CardHeader>
              <CardContent>
                {users.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Users className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>No users found</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="data-table w-full">
                      <thead>
                        <tr>
                          <th>User</th>
                          <th>Email</th>
                          <th>Role</th>
                          <th>Subscription</th>
                          <th>Joined</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((user) => (
                          <tr key={user.user_id} data-testid={`user-${user.user_id}`}>
                            <td>
                              <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
                                  {user.picture ? (
                                    <img src={user.picture} alt="" className="w-8 h-8 rounded-full" />
                                  ) : (
                                    <Users className="w-4 h-4 text-primary" />
                                  )}
                                </div>
                                <span className="font-medium">{user.name || "N/A"}</span>
                              </div>
                            </td>
                            <td className="text-sm">{user.email}</td>
                            <td>
                              <Badge variant={user.role === "admin" ? "default" : "secondary"}>
                                {user.role}
                              </Badge>
                            </td>
                            <td>{getStatusBadge(user.subscription_status)}</td>
                            <td className="font-mono text-sm text-muted-foreground">
                              {user.created_at ? format(new Date(user.created_at), "MMM d, yyyy") : "N/A"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Invoices Tab */}
          <TabsContent value="invoices">
            <Card className="bg-card border-border" data-testid="invoices-card">
              <CardHeader>
                <CardTitle>Payment Invoices</CardTitle>
                <CardDescription>All payment sessions</CardDescription>
              </CardHeader>
              <CardContent>
                {invoices.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Wallet className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>No invoices found</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="data-table w-full">
                      <thead>
                        <tr>
                          <th>Invoice ID</th>
                          <th>User ID</th>
                          <th>Amount</th>
                          <th>ETH</th>
                          <th>Status</th>
                          <th>Created</th>
                          <th>TX Hash</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoices.map((invoice) => (
                          <tr key={invoice.invoice_id} data-testid={`invoice-${invoice.invoice_id}`}>
                            <td className="font-mono text-xs">{invoice.invoice_id}</td>
                            <td className="font-mono text-xs">{invoice.user_id.slice(0, 12)}...</td>
                            <td className="font-mono">€{invoice.amount_eur}</td>
                            <td className="font-mono text-[#627EEA]">{invoice.amount_eth.toFixed(6)}</td>
                            <td>{getStatusBadge(invoice.status)}</td>
                            <td className="font-mono text-sm text-muted-foreground">
                              {format(new Date(invoice.created_at), "MMM d, HH:mm")}
                            </td>
                            <td className="font-mono text-xs">
                              {invoice.tx_hash ? (
                                <a 
                                  href={`https://etherscan.io/tx/${invoice.tx_hash}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-primary hover:underline"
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
          </TabsContent>

          {/* Subscriptions Tab */}
          <TabsContent value="subscriptions">
            <Card className="bg-card border-border" data-testid="subscriptions-card">
              <CardHeader>
                <CardTitle>Subscriptions</CardTitle>
                <CardDescription>Active and past subscriptions</CardDescription>
              </CardHeader>
              <CardContent>
                {subscriptions.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>No subscriptions found</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="data-table w-full">
                      <thead>
                        <tr>
                          <th>Subscription ID</th>
                          <th>User ID</th>
                          <th>Status</th>
                          <th>Start Date</th>
                          <th>End Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {subscriptions.map((sub) => (
                          <tr key={sub.subscription_id} data-testid={`sub-${sub.subscription_id}`}>
                            <td className="font-mono text-xs">{sub.subscription_id}</td>
                            <td className="font-mono text-xs">{sub.user_id.slice(0, 12)}...</td>
                            <td>{getStatusBadge(sub.status)}</td>
                            <td className="font-mono text-sm text-muted-foreground">
                              {sub.start_at ? format(new Date(sub.start_at), "MMM d, yyyy") : "N/A"}
                            </td>
                            <td className="font-mono text-sm text-muted-foreground">
                              {sub.end_at ? format(new Date(sub.end_at), "MMM d, yyyy") : "N/A"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default AdminPage;
