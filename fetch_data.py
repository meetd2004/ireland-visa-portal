import urllib.request
import json
import os

metadata_url = "https://data.gov.ie/api/3/action/package_show?id=visa-applications-and-decisions-year-and-nationality"
headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
}

try:
    # 1. Fetch metadata to get resource URLs
    print(f"Fetching metadata from {metadata_url}...")
    req = urllib.request.Request(metadata_url, headers=headers)
    with urllib.request.urlopen(req) as response:
        metadata = json.loads(response.read().decode('utf-8'))
        resources = metadata.get("result", {}).get("resources", [])
        
    # Find JSON resource
    json_resource = next((r for r in resources if r.get("format").lower() == "json"), None)
    if not json_resource:
        raise Exception("No JSON resource found in metadata.")
        
    json_url = json_resource.get("url")
    print(f"Found JSON URL: {json_url}")
    
    # 2. Download the JSON data
    print(f"Downloading dataset from {json_url}...")
    req_json = urllib.request.Request(json_url, headers=headers)
    with urllib.request.urlopen(req_json) as response:
        raw_data = response.read()
        try:
            dataset_content = raw_data.decode('utf-8-sig')
            dataset = json.loads(dataset_content)
        except Exception as utf8_err:
            print("UTF-8 decoding failed, trying Latin-1...", utf8_err)
            dataset_content = raw_data.decode('latin-1')
            dataset = json.loads(dataset_content)

        
    # Save the dataset
    output_path = os.path.join(os.path.dirname(__file__), "visa_data.json")
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(dataset, f, indent=2)
    print(f"Successfully saved dataset to {output_path}")
    
    # Print type and first 3 entries
    if isinstance(dataset, list):
        print(f"Dataset is a list of {len(dataset)} items.")
        print("First 3 items:")
        for item in dataset[:3]:
            print(json.dumps(item, indent=2))
    elif isinstance(dataset, dict):
        print("Dataset is a dictionary. Keys:", list(dataset.keys()))
        # print some sample data if there's a data key
        for k in list(dataset.keys())[:3]:
            print(f"Key '{k}': {str(dataset[k])[:200]}...")
            
except Exception as e:
    print("Error occurred:", e)


