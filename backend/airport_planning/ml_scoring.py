import xgboost as xgb
import pandas as pd
import numpy as np
import os

MODEL_PATH = "backend/airport_planning/models/scoring_model.json"

def train_model(data):
    """
    Trains an XGBoost model to score candidate zones.
    data: DataFrame with features and labels (efficiency/suitability score)
    """
    X = data.drop(columns=['score'])
    y = data['score']
    
    model = xgb.XGBRegressor(objective='reg:squarederror')
    model.fit(X, y)
    
    # Save model
    os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)
    model.save_model(MODEL_PATH)
    return model

def predict_score(features):
    """
    Predicts the suitability score for a given set of features.
    features: dict or DataFrame row
    """
    if not os.path.exists(MODEL_PATH):
        print("Model not found. Returning default score.")
        return 0.5 # Return neutral score if no model

    model = xgb.XGBRegressor()
    model.load_model(MODEL_PATH)
    
    # Ensure features match model input
    df = pd.DataFrame([features])
    score = model.predict(df)[0]
    return float(score)

def get_heuristic_score(features):
    """
    Fallback or baseline scoring based on simple heuristics.
    """
    score = 0
    # Example heuristics
    if features.get('distance_to_town_km', 100) < 20:
        score += 30
    if features.get('flatness_index', 0) > 0.8:
        score += 40
    # ... more logic
    return min(100, score)
