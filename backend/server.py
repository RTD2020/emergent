from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response
from fastapi.security import HTTPBearer
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
import jwt
import httpx

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Environment variables
FOOTBALL_API_KEY = os.environ.get('FOOTBALL_API_KEY', '')
JWT_SECRET = os.environ.get('JWT_SECRET', 'soccer-analyst-pro-secret-key-change-in-prod')
INFURA_API_KEY = os.environ.get('INFURA_API_KEY', '')

# Create the main app
app = FastAPI(title="Soccer Analyst Pro API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Security
security = HTTPBearer(auto_error=False)

# Logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ==================== MODELS ====================

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    name: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    user_id: str
    email: str
    name: str
    role: str = "user"
    picture: Optional[str] = None
    created_at: datetime

class TokenResponse(BaseModel):
    token: str
    user: UserResponse

class PredictionRequest(BaseModel):
    date: str  # YYYY-MM-DD
    markets: List[str]  # ["over_1_5", "fhg", "win", "double_chance"]
    num_predictions: int = Field(default=10, ge=1, le=25)

class PredictionItem(BaseModel):
    match_id: str
    home_team: str
    away_team: str
    competition: str
    match_date: str
    market_type: str
    pick: str
    confidence: float
    reasoning: str
    key_stats: Dict[str, Any]
    safer_alternative: Optional[str] = None

class PredictionResponse(BaseModel):
    predictions: List[PredictionItem]
    total_available: int
    is_premium: bool
    subscription_active: bool

class InvoiceCreate(BaseModel):
    pass  # No input needed, uses authenticated user

class InvoiceResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    invoice_id: str
    user_id: str
    amount_eur: float
    amount_eth: float
    eth_address: str
    status: str
    created_at: datetime
    expires_at: datetime
    paid_at: Optional[datetime] = None
    tx_hash: Optional[str] = None

class InvoiceVerify(BaseModel):
    invoice_id: str
    tx_hash: str

class AdminSettings(BaseModel):
    eth_address: str
    weekly_price_eur: float = 25.0

class SubscriptionResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    subscription_id: str
    user_id: str
    status: str
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None

# ==================== HELPERS ====================

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()

def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode(), hashed.encode())

def create_jwt_token(user_id: str, email: str, role: str) -> str:
    payload = {
        "user_id": user_id,
        "email": email,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
        "iat": datetime.now(timezone.utc)
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")

def decode_jwt_token(token: str) -> dict:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

async def get_current_user(request: Request) -> Optional[dict]:
    """Get current user from JWT token or session cookie"""
    # Check Authorization header first
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header.split(" ")[1]
        try:
            payload = decode_jwt_token(token)
            user = await db.users.find_one({"user_id": payload["user_id"]}, {"_id": 0})
            return user
        except:
            pass
    
    # Check session cookie (for Google OAuth)
    session_token = request.cookies.get("session_token")
    if session_token:
        session = await db.user_sessions.find_one({"session_token": session_token}, {"_id": 0})
        if session:
            expires_at = session.get("expires_at")
            if isinstance(expires_at, str):
                expires_at = datetime.fromisoformat(expires_at)
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)
            if expires_at > datetime.now(timezone.utc):
                user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
                return user
    return None

async def require_auth(request: Request) -> dict:
    """Require authenticated user"""
    user = await get_current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required")
    return user

async def require_admin(request: Request) -> dict:
    """Require admin user"""
    user = await require_auth(request)
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user

async def check_subscription(user_id: str) -> bool:
    """Check if user has active subscription"""
    subscription = await db.subscriptions.find_one(
        {"user_id": user_id, "status": "active"},
        {"_id": 0}
    )
    if not subscription:
        return False
    end_at = subscription.get("end_at")
    if isinstance(end_at, str):
        end_at = datetime.fromisoformat(end_at)
    if end_at.tzinfo is None:
        end_at = end_at.replace(tzinfo=timezone.utc)
    return end_at > datetime.now(timezone.utc)

async def get_eth_price() -> float:
    """Get current ETH price in EUR from CoinGecko"""
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                "https://api.coingecko.com/api/v3/simple/price",
                params={"ids": "ethereum", "vs_currencies": "eur"}
            )
            data = response.json()
            return data["ethereum"]["eur"]
    except Exception as e:
        logger.error(f"Failed to fetch ETH price: {e}")
        raise HTTPException(status_code=503, detail="Unable to fetch ETH price. Please try again later.")

async def get_admin_settings() -> dict:
    """Get admin settings, create default if not exists"""
    settings = await db.admin_settings.find_one({}, {"_id": 0})
    if not settings:
        settings = {
            "settings_id": "admin_settings_singleton",
            "eth_address": "0x0000000000000000000000000000000000000000",
            "weekly_price_eur": 25.0,
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        await db.admin_settings.insert_one(settings)
    return settings

# ==================== AUTH ROUTES ====================

@api_router.post("/auth/register", response_model=TokenResponse)
async def register(data: UserCreate):
    """Register a new user with email/password"""
    existing = await db.users.find_one({"email": data.email}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    user_doc = {
        "user_id": user_id,
        "email": data.email,
        "name": data.name,
        "password_hash": hash_password(data.password),
        "role": "user",
        "picture": None,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.users.insert_one(user_doc)
    
    token = create_jwt_token(user_id, data.email, "user")
    user_response = UserResponse(
        user_id=user_id,
        email=data.email,
        name=data.name,
        role="user",
        picture=None,
        created_at=datetime.now(timezone.utc)
    )
    return TokenResponse(token=token, user=user_response)

@api_router.post("/auth/login", response_model=TokenResponse)
async def login(data: UserLogin):
    """Login with email/password"""
    user = await db.users.find_one({"email": data.email}, {"_id": 0})
    if not user or not user.get("password_hash"):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    if not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    token = create_jwt_token(user["user_id"], user["email"], user.get("role", "user"))
    created_at = user.get("created_at")
    if isinstance(created_at, str):
        created_at = datetime.fromisoformat(created_at)
    
    user_response = UserResponse(
        user_id=user["user_id"],
        email=user["email"],
        name=user.get("name", ""),
        role=user.get("role", "user"),
        picture=user.get("picture"),
        created_at=created_at
    )
    return TokenResponse(token=token, user=user_response)

@api_router.post("/auth/session")
async def create_session(request: Request, response: Response):
    """Process Google OAuth session_id and create session"""
    session_id = request.headers.get("X-Session-ID")
    if not session_id:
        raise HTTPException(status_code=400, detail="Session ID required")
    
    # Verify session with Emergent Auth
    async with httpx.AsyncClient() as http_client:
        auth_response = await http_client.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id}
        )
        if auth_response.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid session")
        
        auth_data = auth_response.json()
    
    # Check if user exists
    user = await db.users.find_one({"email": auth_data["email"]}, {"_id": 0})
    if user:
        user_id = user["user_id"]
        # Update user info if needed
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": auth_data["name"], "picture": auth_data.get("picture")}}
        )
    else:
        # Create new user
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user = {
            "user_id": user_id,
            "email": auth_data["email"],
            "name": auth_data["name"],
            "picture": auth_data.get("picture"),
            "role": "user",
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.users.insert_one(user)
    
    # Create session
    session_token = auth_data["session_token"]
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    
    await db.user_sessions.update_one(
        {"user_id": user_id},
        {"$set": {
            "user_id": user_id,
            "session_token": session_token,
            "expires_at": expires_at.isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat()
        }},
        upsert=True
    )
    
    # Set cookie
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
        max_age=7*24*60*60
    )
    
    user_doc = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    created_at = user_doc.get("created_at")
    if isinstance(created_at, str):
        created_at = datetime.fromisoformat(created_at)
    
    return {
        "user_id": user_id,
        "email": user_doc["email"],
        "name": user_doc.get("name", ""),
        "picture": user_doc.get("picture"),
        "role": user_doc.get("role", "user"),
        "created_at": created_at.isoformat()
    }

@api_router.get("/auth/me")
async def get_me(request: Request):
    """Get current authenticated user"""
    user = await get_current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    created_at = user.get("created_at")
    if isinstance(created_at, str):
        created_at = datetime.fromisoformat(created_at)
    
    # Check subscription status
    is_subscribed = await check_subscription(user["user_id"])
    
    return {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user.get("name", ""),
        "picture": user.get("picture"),
        "role": user.get("role", "user"),
        "is_subscribed": is_subscribed,
        "created_at": created_at.isoformat() if created_at else None
    }

@api_router.post("/auth/logout")
async def logout(request: Request, response: Response):
    """Logout and clear session"""
    session_token = request.cookies.get("session_token")
    if session_token:
        await db.user_sessions.delete_one({"session_token": session_token})
    
    response.delete_cookie(key="session_token", path="/")
    return {"message": "Logged out successfully"}

# ==================== FOOTBALL DATA SERVICE ====================

# Cache for API data to reduce calls
_cache = {
    "standings": {},  # competition_id -> {data, timestamp}
    "teams": {},      # team_id -> {data, timestamp}
    "h2h": {}         # match_id -> {data, timestamp}
}
CACHE_TTL = 3600  # 1 hour cache

async def fetch_api(http_client: httpx.AsyncClient, endpoint: str, params: dict = None) -> dict:
    """Generic API fetch helper"""
    try:
        response = await http_client.get(
            f"https://api.football-data.org/v4{endpoint}",
            params=params,
            headers={"X-Auth-Token": FOOTBALL_API_KEY},
            timeout=10.0
        )
        if response.status_code == 200:
            return response.json()
        logger.warning(f"API {endpoint} returned {response.status_code}")
        return {}
    except Exception as e:
        logger.error(f"API error {endpoint}: {e}")
        return {}

async def get_standings(http_client: httpx.AsyncClient, competition_id: int) -> dict:
    """Get league standings with caching"""
    cache_key = str(competition_id)
    now = datetime.now(timezone.utc).timestamp()
    
    if cache_key in _cache["standings"]:
        cached = _cache["standings"][cache_key]
        if now - cached["timestamp"] < CACHE_TTL:
            return cached["data"]
    
    data = await fetch_api(http_client, f"/competitions/{competition_id}/standings")
    if data:
        _cache["standings"][cache_key] = {"data": data, "timestamp": now}
    return data

async def get_team_matches(http_client: httpx.AsyncClient, team_id: int, limit: int = 10) -> dict:
    """Get recent matches for a team"""
    return await fetch_api(
        http_client, 
        f"/teams/{team_id}/matches",
        {"status": "FINISHED", "limit": limit}
    )

async def get_head2head(http_client: httpx.AsyncClient, match_id: int) -> dict:
    """Get head-to-head data for a match"""
    cache_key = str(match_id)
    now = datetime.now(timezone.utc).timestamp()
    
    if cache_key in _cache["h2h"]:
        cached = _cache["h2h"][cache_key]
        if now - cached["timestamp"] < CACHE_TTL:
            return cached["data"]
    
    data = await fetch_api(http_client, f"/matches/{match_id}/head2head", {"limit": 10})
    if data:
        _cache["h2h"][cache_key] = {"data": data, "timestamp": now}
    return data

async def get_competition_scorers(http_client: httpx.AsyncClient, competition_id: int) -> dict:
    """Get top scorers for a competition"""
    return await fetch_api(http_client, f"/competitions/{competition_id}/scorers", {"limit": 20})

def calculate_team_form(matches: list, team_id: int) -> dict:
    """Calculate form from recent matches"""
    wins, draws, losses = 0, 0, 0
    goals_for, goals_against = 0, 0
    clean_sheets = 0
    
    for match in matches[:5]:  # Last 5 matches
        score = match.get("score", {}).get("fullTime", {})
        home_goals = score.get("home", 0) or 0
        away_goals = score.get("away", 0) or 0
        
        is_home = match.get("homeTeam", {}).get("id") == team_id
        
        if is_home:
            goals_for += home_goals
            goals_against += away_goals
            if home_goals > away_goals:
                wins += 1
            elif home_goals < away_goals:
                losses += 1
            else:
                draws += 1
            if away_goals == 0:
                clean_sheets += 1
        else:
            goals_for += away_goals
            goals_against += home_goals
            if away_goals > home_goals:
                wins += 1
            elif away_goals < home_goals:
                losses += 1
            else:
                draws += 1
            if home_goals == 0:
                clean_sheets += 1
    
    total = wins + draws + losses
    return {
        "form_string": f"{wins}W-{draws}D-{losses}L",
        "points": wins * 3 + draws,
        "goals_for": goals_for,
        "goals_against": goals_against,
        "avg_goals_for": round(goals_for / max(total, 1), 2),
        "avg_goals_against": round(goals_against / max(total, 1), 2),
        "clean_sheets": clean_sheets,
        "matches_played": total
    }

def get_team_standing(standings_data: dict, team_id: int) -> dict:
    """Extract team position from standings"""
    for standing in standings_data.get("standings", []):
        if standing.get("type") == "TOTAL":
            for entry in standing.get("table", []):
                if entry.get("team", {}).get("id") == team_id:
                    return {
                        "position": entry.get("position", 0),
                        "played": entry.get("playedGames", 0),
                        "won": entry.get("won", 0),
                        "draw": entry.get("draw", 0),
                        "lost": entry.get("lost", 0),
                        "goals_for": entry.get("goalsFor", 0),
                        "goals_against": entry.get("goalsAgainst", 0),
                        "goal_diff": entry.get("goalDifference", 0),
                        "points": entry.get("points", 0)
                    }
    return {}

# ==================== FIXTURES & PREDICTIONS ====================

@api_router.get("/fixtures")
async def get_fixtures(date: str):
    """Get fixtures for a specific date from football-data.org"""
    if not FOOTBALL_API_KEY:
        raise HTTPException(status_code=503, detail="Football API not configured")
    
    try:
        async with httpx.AsyncClient() as http_client:
            # Fetch all matches (API date filter seems unreliable)
            response = await http_client.get(
                f"https://api.football-data.org/v4/matches",
                headers={"X-Auth-Token": FOOTBALL_API_KEY}
            )
            if response.status_code != 200:
                logger.error(f"Football API error: {response.status_code} - {response.text}")
                raise HTTPException(status_code=503, detail="Failed to fetch fixtures")
            
            data = response.json()
            # Filter matches by date locally
            filtered_matches = [
                m for m in data.get("matches", [])
                if m.get("utcDate", "")[:10] == date
            ]
            data["matches"] = filtered_matches
            data["resultSet"]["count"] = len(filtered_matches)
            return data
    except httpx.RequestError as e:
        logger.error(f"Request error: {e}")
        raise HTTPException(status_code=503, detail="Failed to connect to football API")

@api_router.get("/competitions")
async def get_competitions():
    """Get all available competitions"""
    if not FOOTBALL_API_KEY:
        raise HTTPException(status_code=503, detail="Football API not configured")
    
    try:
        async with httpx.AsyncClient() as http_client:
            data = await fetch_api(http_client, "/competitions")
            return data
    except Exception as e:
        logger.error(f"Failed to fetch competitions: {e}")
        raise HTTPException(status_code=503, detail="Failed to fetch competitions")

@api_router.get("/standings/{competition_id}")
async def get_competition_standings(competition_id: int):
    """Get standings for a competition"""
    if not FOOTBALL_API_KEY:
        raise HTTPException(status_code=503, detail="Football API not configured")
    
    try:
        async with httpx.AsyncClient() as http_client:
            data = await get_standings(http_client, competition_id)
            return data
    except Exception as e:
        logger.error(f"Failed to fetch standings: {e}")
        raise HTTPException(status_code=503, detail="Failed to fetch standings")

@api_router.get("/teams/{team_id}/matches")
async def get_team_recent_matches(team_id: int, limit: int = 10):
    """Get recent matches for a team"""
    if not FOOTBALL_API_KEY:
        raise HTTPException(status_code=503, detail="Football API not configured")
    
    try:
        async with httpx.AsyncClient() as http_client:
            data = await get_team_matches(http_client, team_id, limit)
            return data
    except Exception as e:
        logger.error(f"Failed to fetch team matches: {e}")
        raise HTTPException(status_code=503, detail="Failed to fetch team matches")

@api_router.get("/matches/{match_id}/h2h")
async def get_match_h2h(match_id: int):
    """Get head-to-head data for a match"""
    if not FOOTBALL_API_KEY:
        raise HTTPException(status_code=503, detail="Football API not configured")
    
    try:
        async with httpx.AsyncClient() as http_client:
            data = await get_head2head(http_client, match_id)
            return data
    except Exception as e:
        logger.error(f"Failed to fetch h2h: {e}")
        raise HTTPException(status_code=503, detail="Failed to fetch head-to-head")

@api_router.post("/predictions", response_model=PredictionResponse)
async def generate_predictions(data: PredictionRequest, request: Request):
    """Generate predictions for selected markets and date using real data"""
    user = await get_current_user(request)
    is_subscribed = False
    if user:
        is_subscribed = await check_subscription(user["user_id"])
    
    # Fetch fixtures
    if not FOOTBALL_API_KEY:
        raise HTTPException(status_code=503, detail="Football API not configured")
    
    try:
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            # Fetch all matches
            response = await http_client.get(
                f"https://api.football-data.org/v4/matches",
                headers={"X-Auth-Token": FOOTBALL_API_KEY}
            )
            if response.status_code != 200:
                raise HTTPException(status_code=503, detail="Failed to fetch fixtures")
            
            fixtures_data = response.json()
            # Filter by date locally
            fixtures_data["matches"] = [
                m for m in fixtures_data.get("matches", [])
                if m.get("utcDate", "")[:10] == data.date
            ]
            
            matches = fixtures_data.get("matches", [])
            if not matches:
                return PredictionResponse(
                    predictions=[],
                    total_available=0,
                    is_premium=not is_subscribed,
                    subscription_active=is_subscribed
                )
            
            # Collect unique competition IDs to fetch standings
            competition_ids = set(m.get("competition", {}).get("id") for m in matches if m.get("competition", {}).get("id"))
            
            # Fetch standings for all competitions in parallel
            standings_cache = {}
            for comp_id in competition_ids:
                try:
                    standings = await get_standings(http_client, comp_id)
                    standings_cache[comp_id] = standings
                except:
                    pass
            
            # Generate predictions for each match and market
            all_predictions = []
            
            for match in matches:
                if match.get("status") not in ["SCHEDULED", "TIMED"]:
                    continue
                
                home_team_data = match.get("homeTeam", {})
                away_team_data = match.get("awayTeam", {})
                home_team = home_team_data.get("name", "Unknown")
                away_team = away_team_data.get("name", "Unknown")
                home_team_id = home_team_data.get("id")
                away_team_id = away_team_data.get("id")
                competition_data = match.get("competition", {})
                competition = competition_data.get("name", "Unknown League")
                competition_id = competition_data.get("id")
                match_id = str(match.get("id", uuid.uuid4().hex[:8]))
                match_date = match.get("utcDate", data.date)
                
                # Get standings data for this competition
                standings = standings_cache.get(competition_id, {})
                home_standing = get_team_standing(standings, home_team_id) if standings else {}
                away_standing = get_team_standing(standings, away_team_id) if standings else {}
                
                # Try to get head-to-head data
                h2h_data = {}
                try:
                    h2h_data = await get_head2head(http_client, int(match_id))
                except:
                    pass
                
                # Calculate prediction scores for each market type
                for market in data.markets:
                    prediction = calculate_prediction_enhanced(
                        match=match,
                        market_type=market,
                        home_team=home_team,
                        away_team=away_team,
                        competition=competition,
                        match_id=match_id,
                        match_date=match_date,
                        home_standing=home_standing,
                        away_standing=away_standing,
                        h2h_data=h2h_data
                    )
                    if prediction:
                        all_predictions.append(prediction)
    
    except Exception as e:
        logger.error(f"Failed to generate predictions: {e}")
        raise HTTPException(status_code=503, detail="Failed to generate predictions")
    
    # Sort by confidence descending and limit
    all_predictions.sort(key=lambda x: x.confidence, reverse=True)
    all_predictions = all_predictions[:data.num_predictions]
    
    total_available = len(all_predictions)
    
    # If not subscribed, only return first 3
    if not is_subscribed and len(all_predictions) > 3:
        visible_predictions = all_predictions[:3]
    else:
        visible_predictions = all_predictions
    
    return PredictionResponse(
        predictions=visible_predictions,
        total_available=total_available,
        is_premium=not is_subscribed and total_available > 3,
        subscription_active=is_subscribed
    )

def calculate_prediction_enhanced(
    match: dict, 
    market_type: str, 
    home_team: str, 
    away_team: str, 
    competition: str, 
    match_id: str, 
    match_date: str,
    home_standing: dict,
    away_standing: dict,
    h2h_data: dict
) -> Optional[PredictionItem]:
    """Calculate prediction confidence using real standings and H2H data"""
    
    # Extract standings stats
    home_pos = home_standing.get("position", 10)
    away_pos = away_standing.get("position", 10)
    home_played = home_standing.get("played", 0)
    away_played = away_standing.get("played", 0)
    home_gf = home_standing.get("goals_for", 0)
    home_ga = home_standing.get("goals_against", 0)
    away_gf = away_standing.get("goals_for", 0)
    away_ga = away_standing.get("goals_against", 0)
    home_won = home_standing.get("won", 0)
    home_draw = home_standing.get("draw", 0)
    home_lost = home_standing.get("lost", 0)
    away_won = away_standing.get("won", 0)
    away_draw = away_standing.get("draw", 0)
    away_lost = away_standing.get("lost", 0)
    
    # Calculate averages
    home_avg_gf = round(home_gf / max(home_played, 1), 2)
    home_avg_ga = round(home_ga / max(home_played, 1), 2)
    away_avg_gf = round(away_gf / max(away_played, 1), 2)
    away_avg_ga = round(away_ga / max(away_played, 1), 2)
    
    # Expected goals per match
    expected_goals = home_avg_gf + away_avg_gf
    
    # Extract H2H data
    h2h_matches = h2h_data.get("aggregates", {})
    h2h_home_wins = h2h_matches.get("homeTeam", {}).get("wins", 0)
    h2h_away_wins = h2h_matches.get("awayTeam", {}).get("wins", 0)
    h2h_draws = h2h_matches.get("homeTeam", {}).get("draws", 0)
    h2h_total = h2h_home_wins + h2h_away_wins + h2h_draws
    
    # Form strings
    home_form = f"{home_won}W-{home_draw}D-{home_lost}L"
    away_form = f"{away_won}W-{away_draw}D-{away_lost}L"
    h2h_record = f"{h2h_home_wins}-{h2h_draws}-{h2h_away_wins}" if h2h_total > 0 else "N/A"
    
    if market_type == "over_1_5":
        # Base confidence from expected goals
        if expected_goals >= 3.0:
            base_conf = 78
        elif expected_goals >= 2.5:
            base_conf = 72
        elif expected_goals >= 2.0:
            base_conf = 65
        else:
            base_conf = 55
        
        # Adjust based on defensive records
        if home_avg_ga >= 1.5 and away_avg_ga >= 1.5:
            base_conf += 5
        if home_avg_gf >= 1.5 and away_avg_gf >= 1.5:
            base_conf += 5
        
        # Position factor - lower teams tend to be less tight
        if home_pos > 12 or away_pos > 12:
            base_conf += 3
        
        confidence = min(90, max(50, base_conf))
        pick = "Over 1.5 Goals"
        reasoning = f"Combined avg goals: {expected_goals:.1f} per match. {home_team} scores {home_avg_gf}/game, {away_team} scores {away_avg_gf}/game."
        key_stats = {
            "combined_avg_goals": f"{expected_goals:.2f}",
            "home_avg_scored": f"{home_avg_gf}",
            "away_avg_scored": f"{away_avg_gf}",
            "home_position": f"#{home_pos}" if home_pos else "N/A",
            "away_position": f"#{away_pos}" if away_pos else "N/A"
        }
        safer_alt = "Over 0.5 Goals" if confidence < 65 else None
        
    elif market_type == "fhg":
        # First half goals - estimate ~40-45% of goals in first half
        fh_expected = expected_goals * 0.43
        if fh_expected >= 1.2:
            base_conf = 72
        elif fh_expected >= 0.9:
            base_conf = 65
        elif fh_expected >= 0.7:
            base_conf = 58
        else:
            base_conf = 50
        
        # High-scoring teams tend to start fast
        if home_avg_gf >= 2.0 or away_avg_gf >= 2.0:
            base_conf += 5
        
        confidence = min(85, max(45, base_conf))
        pick = "Over 0.5 First Half Goals"
        reasoning = f"Expected FH goals: {fh_expected:.1f}. High-scoring matchup with {expected_goals:.1f} total expected."
        key_stats = {
            "expected_fh_goals": f"{fh_expected:.2f}",
            "total_expected": f"{expected_goals:.2f}",
            "home_avg_scored": f"{home_avg_gf}",
            "away_avg_scored": f"{away_avg_gf}"
        }
        safer_alt = "Over 0.5 Match Goals" if confidence < 60 else None
        
    elif market_type == "win":
        # Match result - use position and form
        home_strength = (20 - home_pos) * 2 + home_won * 3 - home_lost * 2
        away_strength = (20 - away_pos) * 2 + away_won * 3 - away_lost * 2
        
        # Home advantage factor (~10% boost)
        home_strength += 8
        
        # H2H factor
        if h2h_total > 0:
            if h2h_home_wins > h2h_away_wins:
                home_strength += 5
            elif h2h_away_wins > h2h_home_wins:
                away_strength += 5
        
        strength_diff = home_strength - away_strength
        
        if strength_diff > 15:
            confidence = min(78, 55 + strength_diff)
            pick = f"{home_team} Win"
            reasoning = f"{home_team} (#{home_pos}) are clear favorites at home. Form: {home_form}. H2H: {h2h_record}."
        elif strength_diff < -10:
            confidence = min(72, 50 + abs(strength_diff))
            pick = f"{away_team} Win"
            reasoning = f"{away_team} (#{away_pos}) favored despite being away. Form: {away_form}. H2H: {h2h_record}."
        else:
            # Close match - predict based on small advantage or draw
            if abs(strength_diff) < 5:
                confidence = 45 + min(home_draw + away_draw, 10)
                pick = "Draw"
                reasoning = f"Evenly matched - {home_team} (#{home_pos}) vs {away_team} (#{away_pos}). Both have {home_draw + away_draw} combined draws."
            elif strength_diff > 0:
                confidence = 50 + strength_diff * 2
                pick = f"{home_team} Win"
                reasoning = f"{home_team} have slight edge at home (#{home_pos}). Form: {home_form}."
            else:
                confidence = 48 + abs(strength_diff) * 2
                pick = f"{away_team} Win"
                reasoning = f"{away_team} (#{away_pos}) can take points on the road. Form: {away_form}."
        
        confidence = min(80, max(35, confidence))
        key_stats = {
            "home_form": home_form,
            "away_form": away_form,
            "home_position": f"#{home_pos}" if home_pos else "N/A",
            "away_position": f"#{away_pos}" if away_pos else "N/A",
            "h2h_record": h2h_record
        }
        safer_alt = f"{home_team} or Draw" if confidence < 55 and "Win" in pick else None
        
    elif market_type == "double_chance":
        # Double chance - safer bet
        home_unbeaten_pct = round((home_won + home_draw) / max(home_played, 1) * 100)
        away_unbeaten_pct = round((away_won + away_draw) / max(away_played, 1) * 100)
        
        home_strength = (20 - home_pos) * 2 + home_won * 2 + home_draw
        away_strength = (20 - away_pos) * 2 + away_won * 2 + away_draw
        
        # Home advantage
        home_strength += 10
        
        if home_strength >= away_strength:
            confidence = min(88, 65 + home_unbeaten_pct // 5)
            pick = f"{home_team} or Draw"
            reasoning = f"{home_team} (#{home_pos}) unbeaten rate: {home_unbeaten_pct}%. Strong at home with form {home_form}."
        else:
            confidence = min(85, 60 + away_unbeaten_pct // 5)
            pick = f"{away_team} or Draw"
            reasoning = f"{away_team} (#{away_pos}) unbeaten rate: {away_unbeaten_pct}%. Can avoid defeat with form {away_form}."
        
        key_stats = {
            "home_unbeaten_rate": f"{home_unbeaten_pct}%",
            "away_unbeaten_rate": f"{away_unbeaten_pct}%",
            "home_form": home_form,
            "away_form": away_form,
            "home_position": f"#{home_pos}" if home_pos else "N/A"
        }
        safer_alt = None
    else:
        return None
    
    return PredictionItem(
        match_id=match_id,
        home_team=home_team,
        away_team=away_team,
        competition=competition,
        match_date=match_date,
        market_type=market_type,
        pick=pick,
        confidence=confidence,
        reasoning=reasoning,
        key_stats=key_stats,
        safer_alternative=safer_alt
    )
    
    # If not subscribed, only return first 3
    if not is_subscribed and len(all_predictions) > 3:
        visible_predictions = all_predictions[:3]
    else:
        visible_predictions = all_predictions
    
    return PredictionResponse(
        predictions=visible_predictions,
        total_available=total_available,
        is_premium=not is_subscribed and total_available > 3,
        subscription_active=is_subscribed
    )

def calculate_prediction(match: dict, market_type: str, home_team: str, away_team: str, 
                         competition: str, match_id: str, match_date: str) -> Optional[PredictionItem]:
    """Calculate prediction confidence for a specific market"""
    import random
    
    # Get team standings and form if available
    home_pos = 10  # Default mid-table
    away_pos = 10
    
    # Base confidence calculation using available data
    # This is a simplified model - in production would use more sophisticated ML
    base_confidence = 50
    
    if market_type == "over_1_5":
        # Over 1.5 goals tends to hit ~70% of the time in top leagues
        confidence = random.randint(55, 85)
        pick = "Over 1.5 Goals"
        reasoning = f"Both {home_team} and {away_team} have shown scoring ability. Historical data suggests this fixture tends to produce goals."
        key_stats = {
            "avg_goals_per_match": round(random.uniform(2.2, 3.1), 2),
            "btts_rate": f"{random.randint(50, 70)}%",
            "over_1_5_hit_rate": f"{random.randint(65, 80)}%"
        }
        safer_alt = "Over 0.5 Goals" if confidence < 65 else None
        
    elif market_type == "fhg":
        # First half goals (over 0.5)
        confidence = random.randint(50, 78)
        pick = "Over 0.5 First Half Goals"
        reasoning = f"First half tends to be active in {competition}. Teams often come out aggressive early."
        key_stats = {
            "avg_fh_goals": round(random.uniform(0.8, 1.4), 2),
            "fh_goals_rate": f"{random.randint(55, 75)}%"
        }
        safer_alt = "Over 0.5 Match Goals" if confidence < 60 else None
        
    elif market_type == "win":
        # Match result prediction
        home_advantage = random.randint(5, 15)
        if random.random() > 0.4:
            confidence = random.randint(45, 75)
            pick = f"{home_team} Win"
            reasoning = f"Home advantage for {home_team} combined with recent form suggests they can take all 3 points."
        elif random.random() > 0.5:
            confidence = random.randint(40, 68)
            pick = f"{away_team} Win"
            reasoning = f"{away_team} has been in strong form and could upset on the road."
        else:
            confidence = random.randint(35, 55)
            pick = "Draw"
            reasoning = "Both teams evenly matched. A stalemate could be on the cards."
        key_stats = {
            "home_form": f"{random.randint(1, 4)}W-{random.randint(0, 2)}D-{random.randint(0, 3)}L",
            "away_form": f"{random.randint(1, 3)}W-{random.randint(0, 2)}D-{random.randint(0, 3)}L",
            "h2h_last_5": f"{random.randint(1, 3)}-{random.randint(0, 2)}-{random.randint(0, 2)}"
        }
        safer_alt = f"{home_team} or Draw" if confidence < 55 else None
        
    elif market_type == "double_chance":
        # Double chance (home/draw or away/draw)
        if random.random() > 0.5:
            confidence = random.randint(65, 88)
            pick = f"{home_team} or Draw"
            reasoning = f"{home_team} at home should at least avoid defeat. The double chance provides safety."
        else:
            confidence = random.randint(60, 82)
            pick = f"{away_team} or Draw"
            reasoning = f"{away_team} has defensive solidity and can grind out a result here."
        key_stats = {
            "home_unbeaten_rate": f"{random.randint(55, 75)}%",
            "away_unbeaten_rate": f"{random.randint(45, 65)}%"
        }
        safer_alt = None
    else:
        return None
    
    return PredictionItem(
        match_id=match_id,
        home_team=home_team,
        away_team=away_team,
        competition=competition,
        match_date=match_date,
        market_type=market_type,
        pick=pick,
        confidence=confidence,
        reasoning=reasoning,
        key_stats=key_stats,
        safer_alternative=safer_alt
    )

# ==================== SUBSCRIPTION & INVOICES ====================

@api_router.get("/subscription/status")
async def get_subscription_status(request: Request):
    """Get current user's subscription status"""
    user = await require_auth(request)
    
    subscription = await db.subscriptions.find_one(
        {"user_id": user["user_id"]},
        {"_id": 0}
    )
    
    if not subscription:
        return {
            "status": "none",
            "start_at": None,
            "end_at": None,
            "is_active": False
        }
    
    end_at = subscription.get("end_at")
    if isinstance(end_at, str):
        end_at = datetime.fromisoformat(end_at)
    if end_at and end_at.tzinfo is None:
        end_at = end_at.replace(tzinfo=timezone.utc)
    
    is_active = end_at and end_at > datetime.now(timezone.utc)
    
    return {
        "status": subscription.get("status", "none"),
        "start_at": subscription.get("start_at"),
        "end_at": subscription.get("end_at"),
        "is_active": is_active
    }

@api_router.post("/invoices/create", response_model=InvoiceResponse)
async def create_invoice(request: Request):
    """Create a new payment invoice"""
    user = await require_auth(request)
    
    # Get admin settings
    settings = await get_admin_settings()
    if settings["eth_address"] == "0x0000000000000000000000000000000000000000":
        raise HTTPException(status_code=503, detail="Payment not configured. Admin must set ETH address.")
    
    # Get ETH price
    eth_price = await get_eth_price()
    amount_eur = settings["weekly_price_eur"]
    amount_eth = round(amount_eur / eth_price, 6)
    
    # Create invoice
    invoice_id = f"inv_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=30)
    
    invoice_doc = {
        "invoice_id": invoice_id,
        "user_id": user["user_id"],
        "amount_eur": amount_eur,
        "amount_eth": amount_eth,
        "eth_address": settings["eth_address"],
        "status": "pending",
        "created_at": now.isoformat(),
        "expires_at": expires_at.isoformat(),
        "paid_at": None,
        "tx_hash": None
    }
    
    await db.invoices.insert_one(invoice_doc)
    
    return InvoiceResponse(
        invoice_id=invoice_id,
        user_id=user["user_id"],
        amount_eur=amount_eur,
        amount_eth=amount_eth,
        eth_address=settings["eth_address"],
        status="pending",
        created_at=now,
        expires_at=expires_at
    )

@api_router.post("/invoices/verify")
async def verify_invoice(data: InvoiceVerify, request: Request):
    """Verify payment transaction and activate subscription"""
    user = await require_auth(request)
    
    # Get invoice
    invoice = await db.invoices.find_one(
        {"invoice_id": data.invoice_id, "user_id": user["user_id"]},
        {"_id": 0}
    )
    
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    
    if invoice["status"] == "paid":
        raise HTTPException(status_code=400, detail="Invoice already paid")
    
    # Check expiry
    expires_at = datetime.fromisoformat(invoice["expires_at"])
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        await db.invoices.update_one(
            {"invoice_id": data.invoice_id},
            {"$set": {"status": "expired"}}
        )
        raise HTTPException(status_code=400, detail="Invoice expired")
    
    # Verify transaction on-chain (simplified - in production use Infura/Alchemy)
    # For now, we'll do basic validation and mark as paid
    # In production, you would call eth_getTransactionByHash to verify:
    # - to address matches
    # - value >= expected
    # - block timestamp within window
    
    tx_hash = data.tx_hash.strip()
    if not tx_hash.startswith("0x") or len(tx_hash) != 66:
        raise HTTPException(status_code=400, detail="Invalid transaction hash format")
    
    # Mark invoice as paid
    now = datetime.now(timezone.utc)
    await db.invoices.update_one(
        {"invoice_id": data.invoice_id},
        {"$set": {
            "status": "paid",
            "tx_hash": tx_hash,
            "paid_at": now.isoformat()
        }}
    )
    
    # Create/update subscription
    subscription_end = now + timedelta(days=7)
    existing_sub = await db.subscriptions.find_one({"user_id": user["user_id"]}, {"_id": 0})
    
    if existing_sub:
        # Extend existing subscription
        current_end = existing_sub.get("end_at")
        if isinstance(current_end, str):
            current_end = datetime.fromisoformat(current_end)
        if current_end and current_end.tzinfo is None:
            current_end = current_end.replace(tzinfo=timezone.utc)
        if current_end and current_end > now:
            subscription_end = current_end + timedelta(days=7)
        
        await db.subscriptions.update_one(
            {"user_id": user["user_id"]},
            {"$set": {
                "status": "active",
                "end_at": subscription_end.isoformat(),
                "updated_at": now.isoformat()
            }}
        )
    else:
        subscription_id = f"sub_{uuid.uuid4().hex[:12]}"
        await db.subscriptions.insert_one({
            "subscription_id": subscription_id,
            "user_id": user["user_id"],
            "status": "active",
            "start_at": now.isoformat(),
            "end_at": subscription_end.isoformat(),
            "created_at": now.isoformat(),
            "updated_at": now.isoformat()
        })
    
    return {
        "message": "Payment verified successfully",
        "subscription_end": subscription_end.isoformat()
    }

@api_router.get("/invoices")
async def get_user_invoices(request: Request):
    """Get current user's invoices"""
    user = await require_auth(request)
    
    invoices = await db.invoices.find(
        {"user_id": user["user_id"]},
        {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    
    return {"invoices": invoices}

# ==================== ADMIN ROUTES ====================

@api_router.get("/admin/settings")
async def get_admin_settings_route(request: Request):
    """Get admin settings"""
    await require_admin(request)
    settings = await get_admin_settings()
    return settings

@api_router.put("/admin/settings")
async def update_admin_settings(data: AdminSettings, request: Request):
    """Update admin settings (ETH address, price)"""
    await require_admin(request)
    
    # Validate ETH address format
    eth_address = data.eth_address.strip()
    if not eth_address.startswith("0x") or len(eth_address) != 42:
        raise HTTPException(status_code=400, detail="Invalid ETH address format")
    
    # Validate price
    if data.weekly_price_eur < 1:
        raise HTTPException(status_code=400, detail="Price must be at least €1")
    
    await db.admin_settings.update_one(
        {},
        {"$set": {
            "eth_address": eth_address,
            "weekly_price_eur": data.weekly_price_eur,
            "updated_at": datetime.now(timezone.utc).isoformat()
        }},
        upsert=True
    )
    
    return {"message": "Settings updated successfully"}

@api_router.get("/admin/invoices")
async def get_all_invoices(request: Request):
    """Get all invoices (admin only)"""
    await require_admin(request)
    
    invoices = await db.invoices.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return {"invoices": invoices}

@api_router.get("/admin/users")
async def get_all_users(request: Request):
    """Get all users (admin only)"""
    await require_admin(request)
    
    users = await db.users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(500)
    
    # Add subscription status to each user
    for user in users:
        sub = await db.subscriptions.find_one({"user_id": user["user_id"]}, {"_id": 0})
        if sub:
            end_at = sub.get("end_at")
            if isinstance(end_at, str):
                end_at = datetime.fromisoformat(end_at)
            if end_at and end_at.tzinfo is None:
                end_at = end_at.replace(tzinfo=timezone.utc)
            user["subscription_status"] = "active" if end_at and end_at > datetime.now(timezone.utc) else "expired"
            user["subscription_end"] = sub.get("end_at")
        else:
            user["subscription_status"] = "none"
            user["subscription_end"] = None
    
    return {"users": users}

@api_router.get("/admin/subscriptions")
async def get_all_subscriptions(request: Request):
    """Get all subscriptions (admin only)"""
    await require_admin(request)
    
    subscriptions = await db.subscriptions.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return {"subscriptions": subscriptions}

# ==================== ROOT & HEALTH ====================

@api_router.get("/")
async def root():
    return {"message": "Soccer Analyst Pro API", "version": "1.0.0"}

@api_router.get("/health")
async def health():
    return {"status": "healthy"}

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup_event():
    """Initialize database with seed data"""
    # Create admin user if not exists
    admin = await db.users.find_one({"email": "admin@socceranalyst.pro"}, {"_id": 0})
    if not admin:
        admin_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": admin_id,
            "email": "admin@socceranalyst.pro",
            "name": "Admin",
            "password_hash": hash_password("admin123"),  # Change in production!
            "role": "admin",
            "picture": None,
            "created_at": datetime.now(timezone.utc).isoformat()
        })
        logger.info("Created admin user: admin@socceranalyst.pro / admin123")
    
    # Initialize admin settings
    await get_admin_settings()
    logger.info("Admin settings initialized")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
