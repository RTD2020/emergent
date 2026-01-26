import { useState, useEffect } from "react";
import { format, addDays } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";
import PredictionCard from "@/components/PredictionCard";
import PaywallOverlay from "@/components/PaywallOverlay";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { 
  CalendarIcon, 
  Loader2, 
  TrendingUp, 
  Target, 
  Trophy,
  Activity,
  AlertCircle
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const MARKET_OPTIONS = [
  { id: "over_1_5", label: "Over 1.5 Goals", description: "Match total exceeds 1.5 goals" },
  { id: "fhg", label: "First Half Goals", description: "Goals in the first 45 minutes" },
  { id: "win", label: "Match Result", description: "Home Win / Draw / Away Win" },
  { id: "double_chance", label: "Double Chance", description: "Two outcomes covered" }
];

const LandingPage = () => {
  const { user, isAuthenticated, isSubscribed, token, getAuthHeaders } = useAuth();
  const [date, setDate] = useState(new Date());
  const [selectedMarkets, setSelectedMarkets] = useState(["over_1_5", "win"]);
  const [numPredictions, setNumPredictions] = useState("10");
  const [predictions, setPredictions] = useState([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [isPremium, setIsPremium] = useState(false);

  const handleMarketToggle = (marketId) => {
    setSelectedMarkets(prev => {
      if (prev.includes(marketId)) {
        return prev.filter(m => m !== marketId);
      }
      return [...prev, marketId];
    });
  };

  const handleAnalyze = async () => {
    if (selectedMarkets.length === 0) {
      toast.error("Please select at least one market type");
      return;
    }

    setLoading(true);
    setHasSearched(true);
    
    try {
      const response = await fetch(`${BACKEND_URL}/api/predictions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders()
        },
        credentials: "include",
        body: JSON.stringify({
          date: format(date, "yyyy-MM-dd"),
          markets: selectedMarkets,
          num_predictions: parseInt(numPredictions)
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Failed to generate predictions");
      }

      const data = await response.json();
      setPredictions(data.predictions);
      setTotalAvailable(data.total_available);
      setIsPremium(data.is_premium);
      
      if (data.predictions.length === 0) {
        toast.info("No fixtures found for the selected date");
      } else {
        toast.success(`Generated ${data.predictions.length} predictions`);
      }
    } catch (error) {
      console.error("Analysis error:", error);
      toast.error(error.message || "Failed to analyze fixtures");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B]">
      <Navbar />
      
      {/* Hero Section */}
      <div className="hero-bg relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-20">
          <div className="text-center mb-12">
            <h1 className="font-heading text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mb-4">
              Expert Soccer <span className="text-primary">Predictions</span>
            </h1>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              Data-driven analysis with probability-based predictions. 
              Get the edge with our advanced statistical models.
            </p>
          </div>

          {/* Controls Panel */}
          <div 
            className="bg-card border border-border rounded-xl p-6 max-w-4xl mx-auto"
            data-testid="prediction-controls"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Date Picker */}
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">
                  Match Date
                </Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-full justify-start text-left font-mono h-11 bg-background border-border"
                      data-testid="date-picker-trigger"
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {format(date, "PPP")}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 bg-card border-border" align="start">
                    <Calendar
                      mode="single"
                      selected={date}
                      onSelect={(newDate) => newDate && setDate(newDate)}
                      disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                      initialFocus
                      data-testid="date-calendar"
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Number of Predictions */}
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">
                  Number of Picks
                </Label>
                <Select value={numPredictions} onValueChange={setNumPredictions}>
                  <SelectTrigger 
                    className="h-11 bg-background border-border font-mono"
                    data-testid="num-predictions-select"
                  >
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {[5, 10, 15, 20, 25].map(num => (
                      <SelectItem key={num} value={String(num)}>
                        {num} predictions
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Analyze Button */}
              <div className="flex items-end">
                <Button 
                  onClick={handleAnalyze}
                  disabled={loading || selectedMarkets.length === 0}
                  className="w-full h-11 btn-glow font-bold uppercase tracking-wider"
                  data-testid="analyze-button"
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <Activity className="mr-2 h-4 w-4" />
                      Analyze
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Market Selection */}
            <div className="mt-6 pt-6 border-t border-border">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">
                Market Types
              </Label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {MARKET_OPTIONS.map(market => (
                  <div 
                    key={market.id}
                    className={`
                      p-3 rounded-lg border cursor-pointer transition-all
                      ${selectedMarkets.includes(market.id) 
                        ? "border-primary bg-primary/10" 
                        : "border-border bg-background hover:border-muted-foreground"
                      }
                    `}
                    onClick={() => handleMarketToggle(market.id)}
                    data-testid={`market-${market.id}`}
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox 
                        checked={selectedMarkets.includes(market.id)}
                        className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                      />
                      <span className="text-sm font-medium">{market.label}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 ml-6">
                      {market.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Results Section */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {!hasSearched ? (
          <div className="text-center py-12">
            <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-6">
              <Trophy className="w-10 h-10 text-primary" />
            </div>
            <h3 className="font-heading text-2xl font-bold mb-2">Ready to Analyze</h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              Select your preferred date and markets, then click "Analyze" to generate expert predictions.
            </p>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-card border border-border rounded-xl h-96 skeleton"></div>
            ))}
          </div>
        ) : predictions.length === 0 ? (
          <div className="text-center py-12">
            <div className="w-20 h-20 rounded-full bg-amber-500/10 flex items-center justify-center mx-auto mb-6">
              <AlertCircle className="w-10 h-10 text-amber-500" />
            </div>
            <h3 className="font-heading text-2xl font-bold mb-2">No Fixtures Found</h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              No matches scheduled for {format(date, "MMMM d, yyyy")}. Try selecting a different date.
            </p>
          </div>
        ) : (
          <>
            {/* Results Header */}
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="font-heading text-2xl font-bold">
                  <span className="text-primary">{predictions.length}</span> Predictions
                </h2>
                <p className="text-muted-foreground text-sm">
                  Sorted by confidence • {format(date, "MMMM d, yyyy")}
                </p>
              </div>
              {isPremium && (
                <div className="text-sm text-amber-500 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  {totalAvailable - 3} more predictions available
                </div>
              )}
            </div>

            {/* Prediction Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {predictions.map((prediction, index) => (
                <div 
                  key={`${prediction.match_id}-${prediction.market_type}`}
                  className={`animate-fade-in stagger-${Math.min(index + 1, 5)}`}
                >
                  <PredictionCard prediction={prediction} index={index} />
                </div>
              ))}
            </div>

            {/* Paywall */}
            {isPremium && <PaywallOverlay totalPredictions={totalAvailable} />}
          </>
        )}
      </div>

      {/* Footer */}
      <footer className="border-t border-border py-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-muted-foreground text-sm">
            © 2024 Soccer Analyst Pro. Data powered by Football-Data.org
          </p>
          <p className="text-muted-foreground text-xs mt-2">
            Predictions are for entertainment purposes only. Gamble responsibly.
          </p>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
