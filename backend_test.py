#!/usr/bin/env python3
"""
Backend API Tests for Shift Match
Tests new features: CAC verification, Public profile endpoint and state field
"""

import requests
import json
import sys
import io
import uuid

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

def test_signup_with_cpf_freelancer():
    """Test POST /api/auth/signup with CPF for freelancer"""
    print_test("Signup - Freelancer with CPF")
    
    try:
        # Generate unique email
        test_email = f"test_freelancer_{uuid.uuid4().hex[:8]}@test.com"
        
        signup_data = {
            "email": test_email,
            "password": "test1234",
            "full_name": "Test Freelancer",
            "profile_type": "freelancer",
            "cpf": "111.222.333-44"
        }
        
        response = requests.post(
            f"{BASE_URL}/auth/signup",
            json=signup_data,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("Freelancer signup successful")
            
            # Verify cac_verified is false for freelancer
            if data['user'].get('cac_verified') == False:
                print_success("cac_verified is False for freelancer (correct)")
            else:
                print_error(f"cac_verified should be False for freelancer, got: {data['user'].get('cac_verified')}")
                return False, None, None
            
            # Verify CPF is stored
            if data['user'].get('cpf') == "111.222.333-44":
                print_success(f"CPF stored correctly: {data['user']['cpf']}")
            else:
                print_error(f"CPF not stored correctly: {data['user'].get('cpf')}")
                return False, None, None
            
            print_info(f"Created test user: {test_email}")
            return True, data['access_token'], data['user']['id']
        else:
            print_error(f"Signup failed: {response.status_code} - {response.text}")
            return False, None, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None, None

def test_signup_with_cpf_company():
    """Test POST /api/auth/signup for company (no CPF required)"""
    print_test("Signup - Company without CPF")
    
    try:
        # Generate unique email
        test_email = f"test_company_{uuid.uuid4().hex[:8]}@test.com"
        
        signup_data = {
            "email": test_email,
            "password": "test1234",
            "full_name": "Test Company",
            "profile_type": "company"
        }
        
        response = requests.post(
            f"{BASE_URL}/auth/signup",
            json=signup_data,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("Company signup successful")
            
            # Verify cac_verified is true for company
            if data['user'].get('cac_verified') == True:
                print_success("cac_verified is True for company (correct)")
            else:
                print_error(f"cac_verified should be True for company, got: {data['user'].get('cac_verified')}")
                return False, None, None
            
            print_info(f"Created test company: {test_email}")
            return True, data['access_token'], data['user']['id']
        else:
            print_error(f"Signup failed: {response.status_code} - {response.text}")
            return False, None, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None, None

def test_cac_status(token, expected_status):
    """Test GET /api/cac/status endpoint"""
    print_test(f"CAC Status - Expected: {expected_status}")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/cac/status",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("CAC status endpoint returned 200")
            
            if 'cac_verified' in data:
                print_success(f"cac_verified field present: {data['cac_verified']}")
                
                if data['cac_verified'] == expected_status:
                    print_success(f"Status matches expected: {expected_status}")
                    return True
                else:
                    print_error(f"Status mismatch: expected {expected_status}, got {data['cac_verified']}")
                    return False
            else:
                print_error("cac_verified field missing in response")
                return False
        else:
            print_error(f"Request failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_auth_me_includes_cac_fields(token):
    """Test GET /api/auth/me includes cac_verified and cpf fields"""
    print_test("Auth Me - CAC Fields Present")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/auth/me",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("Auth me endpoint returned 200")
            
            # Check for cac_verified field
            if 'cac_verified' in data:
                print_success(f"cac_verified field present: {data['cac_verified']}")
            else:
                print_error("cac_verified field missing")
                return False
            
            # Check for cpf field
            if 'cpf' in data:
                print_success(f"cpf field present: {data.get('cpf', 'empty')}")
            else:
                print_error("cpf field missing")
                return False
            
            return True
        else:
            print_error(f"Request failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_cac_upload_non_pdf(token):
    """Test POST /api/cac/upload with non-PDF file"""
    print_test("CAC Upload - Non-PDF File Rejection")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        
        # Create a fake text file
        fake_file = io.BytesIO(b"This is not a PDF file")
        files = {'file': ('test.txt', fake_file, 'text/plain')}
        
        response = requests.post(
            f"{BASE_URL}/cac/upload",
            headers=headers,
            files=files,
            timeout=10
        )
        
        if response.status_code == 400:
            print_success("Non-PDF file correctly rejected with 400")
            
            # Check error message
            if "PDF válido" in response.text:
                print_success(f"Correct error message: {response.json().get('detail', '')}")
                return True
            else:
                print_error(f"Unexpected error message: {response.text}")
                return False
        else:
            print_error(f"Expected 400, got {response.status_code}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_cac_upload_small_pdf(token):
    """Test POST /api/cac/upload with too-small PDF"""
    print_test("CAC Upload - Too-Small PDF Rejection")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        
        # Create a very small fake PDF (less than 500 bytes)
        small_pdf = io.BytesIO(b"%PDF-1.4\n" + b"x" * 100)
        files = {'file': ('test.pdf', small_pdf, 'application/pdf')}
        
        response = requests.post(
            f"{BASE_URL}/cac/upload",
            headers=headers,
            files=files,
            timeout=10
        )
        
        if response.status_code == 400:
            print_success("Too-small PDF correctly rejected with 400")
            
            # Check error message
            if "muito pequeno" in response.text:
                print_success(f"Correct error message: {response.json().get('detail', '')}")
                return True
            else:
                print_error(f"Unexpected error message: {response.text}")
                return False
        else:
            print_error(f"Expected 400, got {response.status_code}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def cleanup_test_user(user_id):
    """Clean up test user from database (best effort)"""
    # Note: This would require a delete endpoint or direct DB access
    # For now, we'll just log that cleanup is needed
    print_info(f"Test user {user_id} should be cleaned up (no delete endpoint available)")
    pass

def main():
    print("\n" + "="*60)
    print("SHIFT MATCH - BACKEND API TESTS")
    print("Testing: CAC Verification, Public Profile & State Field")
    print("="*60)
    
    results = []
    test_users_to_cleanup = []
    
    # ===== CAC VERIFICATION TESTS =====
    print("\n" + "="*60)
    print("CAC VERIFICATION FEATURE TESTS")
    print("="*60)
    
    # Test 1: Signup freelancer with CPF (should have cac_verified=false)
    result, freelancer_test_token, freelancer_test_id = test_signup_with_cpf_freelancer()
    results.append(("CAC - Freelancer Signup with CPF", result))
    if freelancer_test_token:
        test_users_to_cleanup.append(freelancer_test_id)
    
    # Test 2: Signup company (should have cac_verified=true)
    result, company_test_token, company_test_id = test_signup_with_cpf_company()
    results.append(("CAC - Company Signup (auto-verified)", result))
    if company_test_token:
        test_users_to_cleanup.append(company_test_id)
    
    # Test 3: CAC status for unverified freelancer
    if freelancer_test_token:
        result = test_cac_status(freelancer_test_token, False)
        results.append(("CAC - Status for Unverified Freelancer", result))
    else:
        results.append(("CAC - Status for Unverified Freelancer", False))
    
    # Test 4: CAC status for verified company
    if company_test_token:
        result = test_cac_status(company_test_token, True)
        results.append(("CAC - Status for Verified Company", result))
    else:
        results.append(("CAC - Status for Verified Company", False))
    
    # Test 5: Auth me includes CAC fields
    if freelancer_test_token:
        result = test_auth_me_includes_cac_fields(freelancer_test_token)
        results.append(("CAC - Auth Me Includes CAC Fields", result))
    else:
        results.append(("CAC - Auth Me Includes CAC Fields", False))
    
    # Test 6: CAC upload - non-PDF rejection
    if freelancer_test_token:
        result = test_cac_upload_non_pdf(freelancer_test_token)
        results.append(("CAC - Upload Non-PDF Rejection", result))
    else:
        results.append(("CAC - Upload Non-PDF Rejection", False))
    
    # Test 7: CAC upload - too-small PDF rejection
    if freelancer_test_token:
        result = test_cac_upload_small_pdf(freelancer_test_token)
        results.append(("CAC - Upload Small PDF Rejection", result))
    else:
        results.append(("CAC - Upload Small PDF Rejection", False))
    
    # Test 8: CAC status for existing verified freelancer (ana@demo.com)
    ana_token, ana_user = login(FREELANCER_EMAIL, FREELANCER_PASSWORD)
    if ana_token:
        result = test_cac_status(ana_token, True)
        results.append(("CAC - Status for Existing Verified User", result))
    else:
        results.append(("CAC - Status for Existing Verified User", False))
    
    # ===== EXISTING FEATURE TESTS =====
    print("\n" + "="*60)
    print("EXISTING FEATURES REGRESSION TESTS")
    print("="*60)
    
    # Test 9: Login as company
    company_token, company_user = login(COMPANY_EMAIL, COMPANY_PASSWORD)
    if not company_token:
        print_error("Company login failed - cannot continue tests")
        results.append(("Company Login", False))
    else:
        results.append(("Company Login", True))
    
    # Test 10: Login as freelancer
    freelancer_token, freelancer_user = login(FREELANCER_EMAIL, FREELANCER_PASSWORD)
    if not freelancer_token:
        print_error("Freelancer login failed - cannot continue tests")
        results.append(("Freelancer Login", False))
    else:
        results.append(("Freelancer Login", True))
    
    # Test 11: Company views freelancer's public profile
    if company_token and freelancer_user:
        result = test_public_profile(
            company_token, 
            freelancer_user['id'], 
            freelancer_user['full_name']
        )
        results.append(("Public Profile - Freelancer", result))
    else:
        results.append(("Public Profile - Freelancer", False))
    
    # Test 12: Freelancer views company's public profile
    if freelancer_token and company_user:
        result = test_public_profile(
            freelancer_token, 
            company_user['id'], 
            company_user['full_name']
        )
        results.append(("Public Profile - Company", result))
    else:
        results.append(("Public Profile - Company", False))
    
    # Test 13: Test profile update with state field
    if freelancer_token and freelancer_user:
        result = test_profile_update_with_state(freelancer_token, freelancer_user)
        results.append(("Profile Update - State Field", result))
    else:
        results.append(("Profile Update - State Field", False))
    
    # Test 14: Test invalid user_id
    if company_token:
        result = test_public_profile_not_found(company_token)
        results.append(("Public Profile - 404 Handling", result))
    else:
        results.append(("Public Profile - 404 Handling", False))
    
    # Cleanup test users
    for user_id in test_users_to_cleanup:
        cleanup_test_user(user_id)
    
    # Summary
    print("\n" + "="*60)
    print("TEST SUMMARY")
    print("="*60)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    # Group results by category
    cac_tests = [(name, result) for name, result in results if name.startswith("CAC")]
    other_tests = [(name, result) for name, result in results if not name.startswith("CAC")]
    
    print("\n🔐 CAC VERIFICATION TESTS:")
    for test_name, result in cac_tests:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"  {status} - {test_name}")
    
    print("\n📋 EXISTING FEATURES TESTS:")
    for test_name, result in other_tests:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"  {status} - {test_name}")
    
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
