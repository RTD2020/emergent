import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Lock, Wallet, Zap } from "lucide-react";

const PaywallOverlay = ({ totalPredictions }) => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
  const handleGetAccess = () => {
    if (!isAuthenticated) {
      const redirectUrl = window.location.origin + "/payment";
      window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
    } else {
      navigate("/payment");
    }
  };

  return (
    <div 
      className="relative bg-gradient-to-t from-[#09090B] via-[#09090B]/95 to-transparent py-16 px-4 -mt-32 pt-40"
      data-testid="paywall-overlay"
    >
      <div className="max-w-md mx-auto text-center">
        {/* Lock Icon */}
        <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center mx-auto mb-6 animate-pulse-glow">
          <Lock className="w-8 h-8 text-primary" />
        </div>

        {/* Title */}
        <h3 className="font-heading text-3xl font-bold tracking-tight mb-3">
          Unlock All <span className="text-primary">{totalPredictions}</span> Predictions
        </h3>
        
        {/* Description */}
        <p className="text-muted-foreground mb-6">
          You're viewing 3 of {totalPredictions} available predictions. 
          Subscribe to access all expert picks with detailed analysis.
        </p>

        {/* Price */}
        <div className="flex items-center justify-center gap-2 mb-6">
          <Wallet className="w-5 h-5 text-[#627EEA]" />
          <span className="font-heading text-2xl font-bold">€25</span>
          <span className="text-muted-foreground">/ week</span>
          <span className="text-xs text-muted-foreground">(paid in ETH)</span>
        </div>

        {/* CTA Button */}
        <Button 
          onClick={handleGetAccess}
          className="btn-glow w-full sm:w-auto h-12 px-8 text-base font-bold uppercase tracking-wider"
          data-testid="paywall-cta"
        >
          <Zap className="w-4 h-4 mr-2" />
          {isAuthenticated ? "Subscribe Now" : "Sign Up to Subscribe"}
        </Button>

        {/* Features */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
          <div className="p-3 rounded-lg bg-card border border-border">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Full Access</p>
            <p className="text-sm font-medium">Up to 25 picks daily</p>
          </div>
          <div className="p-3 rounded-lg bg-card border border-border">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Expert Analysis</p>
            <p className="text-sm font-medium">Detailed reasoning</p>
          </div>
          <div className="p-3 rounded-lg bg-card border border-border">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Pay with</p>
            <p className="text-sm font-medium text-[#627EEA]">Ethereum (ETH)</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PaywallOverlay;
