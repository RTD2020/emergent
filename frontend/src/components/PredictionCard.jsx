import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { TrendingUp, AlertCircle, Trophy, Target } from "lucide-react";

const getMarketBadgeClass = (marketType) => {
  switch (marketType) {
    case "over_1_5":
      return "badge-over-1-5";
    case "fhg":
      return "badge-fhg";
    case "win":
      return "badge-win";
    case "double_chance":
      return "badge-double-chance";
    case "btts":
      return "badge-btts";
    default:
      return "";
  }
};

const getMarketLabel = (marketType) => {
  switch (marketType) {
    case "over_1_5":
      return "Over 1.5";
    case "fhg":
      return "FH Goals";
    case "win":
      return "Match Result";
    case "double_chance":
      return "Double Chance";
    case "btts":
      return "BTTS";
    default:
      return marketType;
  }
};

const getConfidenceColor = (confidence) => {
  if (confidence >= 70) return "confidence-high";
  if (confidence >= 55) return "confidence-medium";
  return "confidence-low";
};

const PredictionCard = ({ prediction, index, isBlurred = false }) => {
  const {
    home_team,
    away_team,
    competition,
    match_date,
    market_type,
    pick,
    confidence,
    reasoning,
    key_stats,
    safer_alternative
  } = prediction;

  const formattedDate = new Date(match_date).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });

  return (
    <Card 
      className={`prediction-card bg-card border-border overflow-hidden ${isBlurred ? "paywall-blur" : ""}`}
      data-testid={`prediction-card-${index}`}
    >
      <CardContent className="p-0">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">
                {competition}
              </p>
              <p className="text-xs text-muted-foreground font-mono">{formattedDate}</p>
            </div>
          </div>
          <Badge className={`${getMarketBadgeClass(market_type)} font-mono text-xs`}>
            {getMarketLabel(market_type)}
          </Badge>
        </div>

        {/* Match Info */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex-1">
              <p className="font-heading text-lg font-bold tracking-tight">{home_team}</p>
              <p className="text-muted-foreground text-sm">vs</p>
              <p className="font-heading text-lg font-bold tracking-tight">{away_team}</p>
            </div>
            
            {/* Confidence Score */}
            <div className="text-center">
              <div className={`font-heading text-4xl font-extrabold ${getConfidenceColor(confidence)}`}>
                {confidence}%
              </div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Confidence</p>
            </div>
          </div>

          {/* Pick */}
          <div className="bg-primary/10 rounded-lg p-3 mb-4 border border-primary/20">
            <div className="flex items-center gap-2 mb-1">
              <Target className="w-4 h-4 text-primary" />
              <span className="text-xs text-muted-foreground uppercase tracking-wider font-medium">Pick</span>
            </div>
            <p className="font-heading text-xl font-bold text-primary">{pick}</p>
          </div>

          {/* Reasoning */}
          <div className="mb-4">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground uppercase tracking-wider font-medium">Analysis</span>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">{reasoning}</p>
          </div>

          {/* Key Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
            {Object.entries(key_stats).map(([key, value]) => (
              <div key={key} className="stat-card">
                <p className="text-xs text-muted-foreground capitalize mb-1">
                  {key.replace(/_/g, " ")}
                </p>
                <p className="font-mono text-sm font-medium text-foreground">{value}</p>
              </div>
            ))}
          </div>

          {/* Safer Alternative */}
          {safer_alternative && (
            <div className="flex items-start gap-2 p-3 bg-amber-500/10 rounded-lg border border-amber-500/20">
              <AlertCircle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-xs text-amber-500 uppercase tracking-wider font-medium mb-1">Safer Alternative</p>
                <p className="text-sm text-amber-100">{safer_alternative}</p>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default PredictionCard;
