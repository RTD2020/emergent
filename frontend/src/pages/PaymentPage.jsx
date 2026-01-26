import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { 
  Wallet, 
  Copy, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  Loader2,
  ExternalLink,
  ArrowLeft
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const PaymentPage = () => {
  const navigate = useNavigate();
  const { getAuthHeaders, checkAuth } = useAuth();
  const [invoice, setInvoice] = useState(null);
  const [txHash, setTxHash] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);

  useEffect(() => {
    if (invoice?.expires_at) {
      const interval = setInterval(() => {
        const expiry = new Date(invoice.expires_at).getTime();
        const now = Date.now();
        const diff = Math.max(0, Math.floor((expiry - now) / 1000));
        setTimeLeft(diff);
        
        if (diff === 0) {
          toast.error("Invoice expired. Please create a new one.");
          setInvoice(null);
        }
      }, 1000);
      
      return () => clearInterval(interval);
    }
  }, [invoice]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const createInvoice = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/invoices/create`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders()
        },
        credentials: "include"
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || "Failed to create invoice");
      }

      const data = await response.json();
      setInvoice(data);
      toast.success("Invoice created successfully");
    } catch (error) {
      console.error("Error creating invoice:", error);
      toast.error(error.message || "Failed to create invoice");
    } finally {
      setLoading(false);
    }
  };

  const verifyPayment = async () => {
    if (!txHash.trim()) {
      toast.error("Please enter a transaction hash");
      return;
    }

    if (!txHash.startsWith("0x") || txHash.length !== 66) {
      toast.error("Invalid transaction hash format");
      return;
    }

    setVerifying(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/invoices/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders()
        },
        credentials: "include",
        body: JSON.stringify({
          invoice_id: invoice.invoice_id,
          tx_hash: txHash
        })
      });

      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.detail || "Verification failed");
      }

      toast.success("Payment verified! Your subscription is now active.");
      await checkAuth(); // Refresh user data
      navigate("/profile");
    } catch (error) {
      console.error("Verification error:", error);
      toast.error(error.message || "Failed to verify payment");
    } finally {
      setVerifying(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#09090B]">
      <Navbar />
      
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Back Link */}
        <button 
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6 transition-colors"
          data-testid="back-btn"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-full bg-[#627EEA]/20 flex items-center justify-center mx-auto mb-4">
            <Wallet className="w-8 h-8 text-[#627EEA]" />
          </div>
          <h1 className="font-heading text-3xl font-bold">Subscribe with ETH</h1>
          <p className="text-muted-foreground mt-2">
            Unlock all predictions for €25/week paid in Ethereum
          </p>
        </div>

        {!invoice ? (
          /* Create Invoice */
          <Card className="bg-card border-border" data-testid="create-invoice-card">
            <CardHeader>
              <CardTitle>Create Payment Invoice</CardTitle>
              <CardDescription>
                Generate an invoice to start the payment process
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="p-4 bg-primary/10 rounded-lg border border-primary/20">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-muted-foreground">Subscription</span>
                  <span className="font-bold">1 Week Access</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Price</span>
                  <span className="font-heading text-2xl font-bold text-primary">€25</span>
                </div>
              </div>

              <div className="text-sm text-muted-foreground space-y-2">
                <p>• ETH amount calculated at current market rate</p>
                <p>• Invoice valid for 30 minutes</p>
                <p>• Subscription activates immediately after verification</p>
              </div>

              <Button 
                onClick={createInvoice}
                disabled={loading}
                className="w-full h-12 btn-glow font-bold"
                data-testid="create-invoice-btn"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating Invoice...
                  </>
                ) : (
                  <>
                    <Wallet className="mr-2 h-4 w-4" />
                    Create Invoice
                  </>
                )}
              </Button>
            </CardContent>
          </Card>
        ) : (
          /* Payment Details */
          <Card className="bg-card border-border" data-testid="payment-details-card">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Payment Details</CardTitle>
                <div className="flex items-center gap-2 text-amber-500">
                  <Clock className="w-4 h-4" />
                  <span className="font-mono font-bold">{formatTime(timeLeft)}</span>
                </div>
              </div>
              <CardDescription>
                Send the exact ETH amount to the address below
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Amount */}
              <div className="p-4 bg-[#627EEA]/10 rounded-lg border border-[#627EEA]/20">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">
                  Amount to Send
                </Label>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-3xl font-bold text-[#627EEA]">
                    {invoice.amount_eth.toFixed(6)} ETH
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyToClipboard(invoice.amount_eth.toFixed(6))}
                    data-testid="copy-amount-btn"
                  >
                    {copied ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground mt-1">
                  ≈ €{invoice.amount_eur}
                </p>
              </div>

              {/* ETH Address */}
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">
                  Send to Address
                </Label>
                <div className="eth-address flex items-center justify-between gap-2">
                  <code className="text-sm text-[#627EEA] break-all" data-testid="eth-address">
                    {invoice.eth_address}
                  </code>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyToClipboard(invoice.eth_address)}
                    className="flex-shrink-0"
                    data-testid="copy-address-btn"
                  >
                    {copied ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>
              </div>

              {/* Warning */}
              <div className="flex items-start gap-3 p-3 bg-amber-500/10 rounded-lg border border-amber-500/20">
                <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-medium text-amber-500 mb-1">Important</p>
                  <p className="text-muted-foreground">
                    Send the exact amount from your wallet. After sending, paste the transaction hash below to verify.
                  </p>
                </div>
              </div>

              {/* TX Hash Input */}
              <div className="space-y-2">
                <Label htmlFor="txHash">Transaction Hash</Label>
                <Input
                  id="txHash"
                  placeholder="0x..."
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  className="font-mono h-11 bg-background border-border"
                  data-testid="tx-hash-input"
                />
              </div>

              {/* Verify Button */}
              <Button 
                onClick={verifyPayment}
                disabled={verifying || !txHash.trim()}
                className="w-full h-12 btn-glow font-bold"
                data-testid="verify-payment-btn"
              >
                {verifying ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Verify Payment
                  </>
                )}
              </Button>

              {/* Etherscan Link */}
              <a 
                href="https://etherscan.io"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                View on Etherscan
              </a>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default PaymentPage;
