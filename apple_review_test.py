#!/usr/bin/env python3
"""
Apple App Store Review Testing
Tests fixes applied for Apple review rejection:
1. Demo account login (conta_teste@gmail.com / admin1234)
2. Signup still works (freelancer with CPF, company)
3. Protected data integrity
4. Core features with demo account
5. Clean up test users
"""

import requests
import json
import sys
import uuid
from pymongo import MongoClient
import os

# Backend URL
BASE_URL = "https://work-connect-202.preview.emergentagent.com/api"

# Demo account credentials for Apple review
DEMO_EMAIL = "conta_teste@gmail.com"
DEMO_PASSWORD = "admin1234"

# Protected users that should exist
PROTECTED_USERS = [
    "s.rayan@acad.ifma.edu.br",
    "clauderacosta@gmail.com"
]

# Protected gig that should exist
PROTECTED_GIG_ID = "91882059-1a8e-400f-838f-db467f2d5574"

def print_test(name):
    print(f"\n{'='*70}")
    print(f"TEST: {name}")
    print('='*70)

def print_success(msg):
    print(f"✅ {msg}")

def print_error(msg):
    print(f"❌ {msg}")

def print_info(msg):
    print(f"ℹ️  {msg}")

def test_demo_account_login():
    """Test 1: Demo account login"""
    print_test("Demo Account Login (conta_teste@gmail.com)")
    
    try:
        response = requests.post(
            f"{BASE_URL}/auth/login",
            json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("Demo account login successful")
            print_info(f"User: {data['user']['full_name']}")
            print_info(f"Profile Type: {data['user']['profile_type']}")
            
            # Verify it's a freelancer
            if data['user']['profile_type'] != 'freelancer':
                print_error(f"Expected freelancer, got {data['user']['profile_type']}")
                return False, None, None
            
            print_success("Profile type is freelancer (correct)")
            
            # Verify CAC is verified
            if not data['user'].get('cac_verified'):
                print_error("CAC should be verified for demo account")
                return False, None, None
            
            print_success("CAC verified is True (correct)")
            
            return True, data['access_token'], data['user']
        else:
            print_error(f"Login failed: {response.status_code} - {response.text}")
            return False, None, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None, None

def test_demo_account_me(token):
    """Test 2: GET /api/auth/me with demo account"""
    print_test("Demo Account - GET /api/auth/me")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/auth/me",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            user = response.json()
            print_success("GET /api/auth/me successful")
            
            # Verify freelancer
            if user['profile_type'] != 'freelancer':
                print_error(f"Expected freelancer, got {user['profile_type']}")
                return False
            
            print_success("Profile type is freelancer")
            
            # Verify CAC verified
            if not user.get('cac_verified'):
                print_error("cac_verified should be True")
                return False
            
            print_success("cac_verified is True")
            
            print_info(f"Full Name: {user.get('full_name')}")
            print_info(f"Email: {user.get('email')}")
            print_info(f"CPF: {user.get('cpf', 'N/A')}")
            
            return True
        else:
            print_error(f"Request failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_freelancer_signup_with_cpf():
    """Test 3: Freelancer signup with CPF still works"""
    print_test("Freelancer Signup with CPF (Backend accepts)")
    
    try:
        test_email = f"test_freelancer_{uuid.uuid4().hex[:8]}@demo.com"
        
        signup_data = {
            "email": test_email,
            "password": "test1234",
            "full_name": "Test Freelancer Apple Review",
            "profile_type": "freelancer",
            "cpf": "111.444.777-35"  # Valid CPF for testing
        }
        
        response = requests.post(
            f"{BASE_URL}/auth/signup",
            json=signup_data,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("Freelancer signup successful")
            
            # Verify cac_verified is false
            if data['user'].get('cac_verified') != False:
                print_error(f"cac_verified should be False, got {data['user'].get('cac_verified')}")
                return False, None
            
            print_success("cac_verified is False (correct)")
            
            # Verify CPF stored
            if not data['user'].get('cpf'):
                print_error("CPF not stored")
                return False, None
            
            print_success(f"CPF stored: {data['user']['cpf']}")
            print_info(f"Created test user: {test_email}")
            
            return True, data['user']['id']
        else:
            print_error(f"Signup failed: {response.status_code} - {response.text}")
            return False, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None

def test_company_signup():
    """Test 4: Company signup still works"""
    print_test("Company Signup (Backend accepts)")
    
    try:
        test_email = f"test_company_{uuid.uuid4().hex[:8]}@demo.com"
        
        signup_data = {
            "email": test_email,
            "password": "test1234",
            "full_name": "Test Company Apple Review",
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
            
            # Verify cac_verified is true
            if data['user'].get('cac_verified') != True:
                print_error(f"cac_verified should be True, got {data['user'].get('cac_verified')}")
                return False, None
            
            print_success("cac_verified is True (correct)")
            print_info(f"Created test company: {test_email}")
            
            return True, data['user']['id']
        else:
            print_error(f"Signup failed: {response.status_code} - {response.text}")
            return False, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None

def test_protected_data_integrity():
    """Test 5: Protected data exists in MongoDB"""
    print_test("Protected Data Integrity Check")
    
    try:
        # Connect to MongoDB
        mongo_url = "mongodb://localhost:27017"
        client = MongoClient(mongo_url)
        db = client["test_database"]
        
        print_info("Connected to MongoDB")
        
        # Check protected users
        for email in PROTECTED_USERS:
            user = db.users.find_one({"email": email})
            if user:
                print_success(f"User exists: {email} ({user.get('profile_type')})")
            else:
                print_error(f"User NOT found: {email}")
                return False
        
        # Check protected gig
        gig = db.gigs.find_one({"id": PROTECTED_GIG_ID})
        if gig:
            print_success(f"Gig exists: {PROTECTED_GIG_ID}")
            print_info(f"Gig title: {gig.get('title')}")
            print_info(f"Gig pay: R$ {gig.get('pay')}")
        else:
            print_error(f"Gig NOT found: {PROTECTED_GIG_ID}")
            return False
        
        client.close()
        return True
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_demo_account_gigs(token):
    """Test 6: Demo account can access gigs"""
    print_test("Demo Account - GET /api/gigs")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/gigs",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            gigs = response.json()
            print_success(f"GET /api/gigs successful - {len(gigs)} gigs returned")
            
            if len(gigs) >= 1:
                print_success("At least 1 gig available")
                print_info(f"First gig: {gigs[0].get('title')}")
            else:
                print_error("No gigs available")
                return False
            
            return True
        else:
            print_error(f"Request failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_demo_account_profile(token):
    """Test 7: Demo account can access profile"""
    print_test("Demo Account - GET /api/profile")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        
        # GET profile (via /api/auth/me)
        response = requests.get(
            f"{BASE_URL}/auth/me",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            profile = response.json()
            print_success("GET profile successful")
            print_info(f"Name: {profile.get('full_name')}")
            print_info(f"City: {profile.get('city', 'N/A')}")
            print_info(f"Bio: {profile.get('bio', 'N/A')[:50]}...")
            return True
        else:
            print_error(f"Request failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_demo_account_profile_update(token, original_user):
    """Test 8: Demo account can update profile"""
    print_test("Demo Account - PUT /api/profile")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        
        # Update bio
        update_data = {
            "bio": "Test bio update for Apple review"
        }
        
        response = requests.put(
            f"{BASE_URL}/profile",
            headers=headers,
            json=update_data,
            timeout=10
        )
        
        if response.status_code == 200:
            updated = response.json()
            print_success("PUT /api/profile successful")
            print_info(f"Updated bio: {updated.get('bio', 'N/A')[:50]}...")
            
            # Restore original bio
            restore_data = {
                "bio": original_user.get('bio', '')
            }
            
            restore_response = requests.put(
                f"{BASE_URL}/profile",
                headers=headers,
                json=restore_data,
                timeout=10
            )
            
            if restore_response.status_code == 200:
                print_success("Profile restored to original")
            
            return True
        else:
            print_error(f"Request failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_demo_account_cac_status(token):
    """Test 9: Demo account CAC status"""
    print_test("Demo Account - GET /api/cac/status")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/cac/status",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("GET /api/cac/status successful")
            
            if data.get('cac_verified') != True:
                print_error(f"cac_verified should be True, got {data.get('cac_verified')}")
                return False
            
            print_success("cac_verified is True (correct)")
            return True
        else:
            print_error(f"Request failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def cleanup_test_users(user_ids):
    """Test 10: Clean up test users created during testing"""
    print_test("Clean Up Test Users")
    
    try:
        # Connect to MongoDB
        mongo_url = "mongodb://localhost:27017"
        client = MongoClient(mongo_url)
        db = client["test_database"]
        
        print_info("Connected to MongoDB")
        
        for user_id in user_ids:
            # Find user email first
            user = db.users.find_one({"id": user_id})
            if user:
                email = user.get('email', 'unknown')
                # Delete user
                result = db.users.delete_one({"id": user_id})
                if result.deleted_count > 0:
                    print_success(f"Deleted test user: {email}")
                else:
                    print_error(f"Failed to delete user: {email}")
            else:
                print_info(f"User {user_id} not found (may have been deleted already)")
        
        client.close()
        return True
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def main():
    print("\n" + "="*70)
    print("APPLE APP STORE REVIEW - BACKEND TESTING")
    print("Testing fixes for Apple review rejection")
    print("="*70)
    
    results = []
    test_users_to_cleanup = []
    
    # Test 1: Demo account login
    result, demo_token, demo_user = test_demo_account_login()
    results.append(("Demo Account Login", result))
    
    if not demo_token:
        print_error("Demo account login failed - cannot continue")
        sys.exit(1)
    
    # Test 2: Demo account /api/auth/me
    result = test_demo_account_me(demo_token)
    results.append(("Demo Account - /api/auth/me", result))
    
    # Test 3: Freelancer signup with CPF
    result, freelancer_id = test_freelancer_signup_with_cpf()
    results.append(("Freelancer Signup with CPF", result))
    if freelancer_id:
        test_users_to_cleanup.append(freelancer_id)
    
    # Test 4: Company signup
    result, company_id = test_company_signup()
    results.append(("Company Signup", result))
    if company_id:
        test_users_to_cleanup.append(company_id)
    
    # Test 5: Protected data integrity
    result = test_protected_data_integrity()
    results.append(("Protected Data Integrity", result))
    
    # Test 6: Demo account can access gigs
    result = test_demo_account_gigs(demo_token)
    results.append(("Demo Account - GET /api/gigs", result))
    
    # Test 7: Demo account can access profile
    result = test_demo_account_profile(demo_token)
    results.append(("Demo Account - GET Profile", result))
    
    # Test 8: Demo account can update profile
    result = test_demo_account_profile_update(demo_token, demo_user)
    results.append(("Demo Account - PUT Profile", result))
    
    # Test 9: Demo account CAC status
    result = test_demo_account_cac_status(demo_token)
    results.append(("Demo Account - CAC Status", result))
    
    # Test 10: Clean up test users
    if test_users_to_cleanup:
        result = cleanup_test_users(test_users_to_cleanup)
        results.append(("Clean Up Test Users", result))
    
    # Summary
    print("\n" + "="*70)
    print("TEST SUMMARY")
    print("="*70)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    for test_name, result in results:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"  {status} - {test_name}")
    
    print("\n" + "="*70)
    print(f"TOTAL: {passed}/{total} tests passed")
    print("="*70)
    
    if passed == total:
        print("\n🎉 All Apple review tests passed!")
        print("\n📋 Summary:")
        print("  ✅ Demo account (conta_teste@gmail.com) working correctly")
        print("  ✅ Freelancer signup with CPF works (backend accepts)")
        print("  ✅ Company signup works (backend accepts)")
        print("  ✅ Protected data integrity verified")
        print("  ✅ Demo account has full access to features")
        print("  ✅ Test users cleaned up")
        sys.exit(0)
    else:
        print(f"\n⚠️  {total - passed} test(s) failed")
        sys.exit(1)

if __name__ == "__main__":
    main()
