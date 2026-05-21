import requests
from bs4 import BeautifulSoup
import urllib.parse

def search_ddg(query):
    url = "https://html.duckduckgo.com/html/?q=" + urllib.parse.quote(query)
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
    resp = requests.get(url, headers=headers)
    soup = BeautifulSoup(resp.text, 'html.parser')
    for a in soup.find_all('a', class_='result__url'):
        return a.get('href').strip()
    return None

print(search_ddg("Thai Hut Somerville MA website"))
