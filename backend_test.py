#!/usr/bin/env python3
"""
Backend API Tests for Shift Match
Tests new features: Public profile endpoint and state field
"""

import requests
import json
import sys

# Backend URL from frontend/.env
BASE_URL = "https://work-connect-202.preview.emergentagent.com/api"

# Test credentials
COMPANY_EMAIL = "cafe@demo.com"
COMPANY_PASSWORD = "demo1234"
FREELANCER_EMAIL = "ana@demo.com"
FREELANCER_PASSWORD = "demo1234"

def print_test(name):
    print(f"\n{'='*60}")
    print(f"TEST: {name}")
    print('='*60)

def print_success(msg):
    print(f"✅ {msg}")

def print_error(msg):
    print(f"❌ {msg}")

def print_info(msg):
    print(f"ℹ️  {msg}")

def login(email, password):
    """Login and return access token and user data"""
    print_test(f"Login as {email}")
    try:
        response = requests.post(
            f"{BASE_URL}/auth/login",
            json={"email": email, "password": password},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success(f"Login successful")
            print_info(f"User: {data['user']['full_name']} ({data['user']['profile_type']})")
            return data['access_token'], data['user']
        else:
            print_error(f"Login failed: {response.status_code} - {response.text}")
            return None, None
    except Exception as e:
        print_error(f"Login exception: {str(e)}")
        return None, None

def test_public_profile(token, user_id, expected_name):
    """Test GET /api/profile/{user_id} endpoint"""
    print_test(f"Public Profile Endpoint - GET /api/profile/{user_id}")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/profile/{user_id}",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            profile = response.json()
            print_success("Public profile endpoint returned 200")
            
            # Verify core required fields (always present)
            core_fields = ["id", "full_name", "profile_type", "rating_average", "rating_count"]
            
            missing_fields = [f for f in core_fields if f not in profile]
            if missing_fields:
                print_error(f"Missing core fields: {missing_fields}")
                return False
            
            print_success("All core fields present")
            
            # Optional fields (may not be present for all user types)
            optional_fields = ["category", "experience_years", "city", "state", "bio", "avatar_base64", "company_name"]
            present_optional = [f for f in optional_fields if f in profile]
            print_info(f"Optional fields present: {', '.join(present_optional)}")
            
            # Verify sensitive fields are NOT present
            sensitive_fields = ["password_hash", "email", "phone"]
            exposed_fields = [f for f in sensitive_fields if f in profile]
            if exposed_fields:
                print_error(f"Sensitive fields exposed: {exposed_fields}")
                return False
            
            print_success("No sensitive fields exposed")
            
            # Verify data
            if profile['full_name'] == expected_name:
                print_success(f"Name matches: {expected_name}")
            else:
                print_error(f"Name mismatch: expected {expected_name}, got {profile['full_name']}")
                return False
            
            # Verify rating fields
            if isinstance(profile['rating_average'], (int, float)) and isinstance(profile['rating_count'], int):
                print_success(f"Rating data: {profile['rating_average']} stars ({profile['rating_count']} reviews)")
            else:
                print_error(f"Invalid rating data types")
                return False
            
            # Display profile info
            print_info(f"Profile Type: {profile['profile_type']}")
            print_info(f"Category: {profile.get('category', 'N/A')}")
            print_info(f"Experience: {profile.get('experience_years', 'N/A')}")
            print_info(f"Location: {profile.get('city', 'N/A')}, {profile.get('state', 'N/A')}")
            print_info(f"Bio: {profile.get('bio', 'N/A')[:50]}...")
            
            return True
        else:
            print_error(f"Request failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_profile_update_with_state(token, user_data):
    """Test PUT /api/profile with state field"""
    print_test("Profile Update with State Field")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        
        # Update profile with state
        update_data = {
            "state": "RJ",
            "city": "Rio de Janeiro"
        }
        
        response = requests.put(
            f"{BASE_URL}/profile",
            headers=headers,
            json=update_data,
            timeout=10
        )
        
        if response.status_code == 200:
            updated_profile = response.json()
            print_success("Profile update successful")
            
            # Verify state was updated
            if updated_profile.get('state') == "RJ":
                print_success(f"State updated to: {updated_profile['state']}")
            else:
                print_error(f"State not updated correctly: {updated_profile.get('state')}")
                return False
            
            # Verify city was updated
            if updated_profile.get('city') == "Rio de Janeiro":
                print_success(f"City updated to: {updated_profile['city']}")
            else:
                print_error(f"City not updated correctly: {updated_profile.get('city')}")
                return False
            
            # Restore original values
            restore_data = {
                "state": user_data.get('state', 'SP'),
                "city": user_data.get('city', 'São Paulo')
            }
            
            restore_response = requests.put(
                f"{BASE_URL}/profile",
                headers=headers,
                json=restore_data,
                timeout=10
            )
            
            if restore_response.status_code == 200:
                print_success("Profile restored to original values")
            else:
                print_error("Failed to restore profile")
            
            return True
        else:
            print_error(f"Update failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_public_profile_not_found(token):
    """Test public profile endpoint with invalid user_id"""
    print_test("Public Profile - Invalid User ID")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/profile/invalid-user-id-12345",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 404:
            print_success("Correctly returns 404 for invalid user_id")
            return True
        else:
            print_error(f"Expected 404, got {response.status_code}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def main():
    print("\n" + "="*60)
    print("SHIFT MATCH - BACKEND API TESTS")
    print("Testing: Public Profile Endpoint & State Field")
    print("="*60)
    
    results = []
    
    # Test 1: Login as company
    company_token, company_user = login(COMPANY_EMAIL, COMPANY_PASSWORD)
    if not company_token:
        print_error("Company login failed - cannot continue tests")
        sys.exit(1)
    results.append(("Company Login", True))
    
    # Test 2: Login as freelancer
    freelancer_token, freelancer_user = login(FREELANCER_EMAIL, FREELANCER_PASSWORD)
    if not freelancer_token:
        print_error("Freelancer login failed - cannot continue tests")
        sys.exit(1)
    results.append(("Freelancer Login", True))
    
    # Test 3: Company views freelancer's public profile
    result = test_public_profile(
        company_token, 
        freelancer_user['id'], 
        freelancer_user['full_name']
    )
    results.append(("Public Profile - Freelancer", result))
    
    # Test 4: Freelancer views company's public profile
    result = test_public_profile(
        freelancer_token, 
        company_user['id'], 
        company_user['full_name']
    )
    results.append(("Public Profile - Company", result))
    
    # Test 5: Test profile update with state field
    result = test_profile_update_with_state(freelancer_token, freelancer_user)
    results.append(("Profile Update - State Field", result))
    
    # Test 6: Test invalid user_id
    result = test_public_profile_not_found(company_token)
    results.append(("Public Profile - 404 Handling", result))
    
    # Summary
    print("\n" + "="*60)
    print("TEST SUMMARY")
    print("="*60)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    for test_name, result in results:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"{status} - {test_name}")
    
    print("\n" + "="*60)
    print(f"TOTAL: {passed}/{total} tests passed")
    print("="*60)
    
    if passed == total:
        print("\n🎉 All backend tests passed!")
        sys.exit(0)
    else:
        print(f"\n⚠️  {total - passed} test(s) failed")
        sys.exit(1)

if __name__ == "__main__":
    main()
