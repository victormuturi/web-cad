from pytrends.request import TrendReq

def test_trends():
    print("Testing Google Trends...")
    try:
        pytrends = TrendReq(hl='en-US', tz=360)
        kw_list = ["EV Charging"]
        pytrends.build_payload(kw_list, cat=0, timeframe='now 7-d', geo='US-NY', gprop='')
        data = pytrends.interest_over_time()
        print(f"Trends Data:\n{data.head()}")
    except Exception as e:
        print(f"Trends Error: {e}")

if __name__ == "__main__":
    test_trends()
