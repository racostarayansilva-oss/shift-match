#!/usr/bin/env python3
"""
Backend API Tests for Shift Match - Post-Cleanup Verification
Tests after major cleanup: JWT_SECRET change, test user deletion, CAC validation relaxation
"""

import requests
import json
import sys
import io
import uuid
from pymongo import MongoClient

# Backend URL
BASE_URL = "https://work-connect-202.preview.emergentagent.com/api"

# MongoDB connection for data verification
MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "test_database"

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

# ===== 1. BACKEND HEALTH AND AUTH TESTS =====

def test_backend_health():
    """Test GET /api/ endpoint"""
    print_test("Backend Health Check")
    
    try:
        response = requests.get(f"{BASE_URL}/", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if data.get("ok") == True:
                print_success("Backend is healthy and responding")
                print_info(f"Message: {data.get('message', 'N/A')}")
                return True
            else:
                print_error(f"Backend returned unexpected response: {data}")
                return False
        else:
            print_error(f"Backend health check failed: {response.status_code}")
            return False
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_signup_company():
    """Test POST /api/auth/signup - Create new company user"""
    print_test("Signup - New Company User")
    
    try:
        test_email = f"test_company_{uuid.uuid4().hex[:8]}@example.com"
        
        signup_data = {
            "email": test_email,
            "password": "TestPass123!",
            "full_name": "Test Company Ltd",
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
            print_info(f"Email: {test_email}")
            print_info(f"User ID: {data['user']['id']}")
            print_info(f"Profile Type: {data['user']['profile_type']}")
            
            # Verify token is present
            if 'access_token' in data:
                print_success("Access token generated")
            else:
                print_error("No access token in response")
                return False, None, None, None
            
            # Verify cac_verified is true for company
            if data['user'].get('cac_verified') == True:
                print_success("Company auto-verified (cac_verified=true)")
            else:
                print_error(f"Company should be auto-verified, got: {data['user'].get('cac_verified')}")
            
            return True, data['access_token'], data['user']['id'], test_email
        else:
            print_error(f"Signup failed: {response.status_code} - {response.text}")
            return False, None, None, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None, None, None

def test_signup_freelancer():
    """Test POST /api/auth/signup - Create new freelancer user"""
    print_test("Signup - New Freelancer User")
    
    try:
        test_email = f"test_freelancer_{uuid.uuid4().hex[:8]}@example.com"
        
        signup_data = {
            "email": test_email,
            "password": "TestPass123!",
            "full_name": "Test Freelancer Silva",
            "profile_type": "freelancer",
            "cpf": "123.456.789-09"  # Valid CPF format
        }
        
        response = requests.post(
            f"{BASE_URL}/auth/signup",
            json=signup_data,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("Freelancer signup successful")
            print_info(f"Email: {test_email}")
            print_info(f"User ID: {data['user']['id']}")
            print_info(f"Profile Type: {data['user']['profile_type']}")
            print_info(f"CPF: {data['user'].get('cpf', 'N/A')}")
            
            # Verify token is present
            if 'access_token' in data:
                print_success("Access token generated")
            else:
                print_error("No access token in response")
                return False, None, None, None
            
            # Verify cac_verified is false for freelancer
            if data['user'].get('cac_verified') == False:
                print_success("Freelancer requires CAC verification (cac_verified=false)")
            else:
                print_error(f"Freelancer should require CAC, got: {data['user'].get('cac_verified')}")
            
            return True, data['access_token'], data['user']['id'], test_email
        else:
            print_error(f"Signup failed: {response.status_code} - {response.text}")
            return False, None, None, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None, None, None

def test_login(email, password):
    """Test POST /api/auth/login"""
    print_test(f"Login - {email}")
    
    try:
        login_data = {
            "email": email,
            "password": password
        }
        
        response = requests.post(
            f"{BASE_URL}/auth/login",
            json=login_data,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("Login successful")
            print_info(f"User: {data['user']['full_name']}")
            print_info(f"Type: {data['user']['profile_type']}")
            
            if 'access_token' in data:
                print_success("Access token received")
                return True, data['access_token']
            else:
                print_error("No access token in response")
                return False, None
        else:
            print_error(f"Login failed: {response.status_code} - {response.text}")
            return False, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None

def test_auth_me(token, expected_email):
    """Test GET /api/auth/me - Verify token works with new JWT_SECRET"""
    print_test(f"Auth Me - Token Verification")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/auth/me",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            print_success("Token verified successfully with new JWT_SECRET")
            print_info(f"User: {data.get('full_name', 'N/A')}")
            print_info(f"Email: {data.get('email', 'N/A')}")
            print_info(f"Type: {data.get('profile_type', 'N/A')}")
            
            # Verify email matches
            if data.get('email') == expected_email:
                print_success(f"Email matches: {expected_email}")
            else:
                print_error(f"Email mismatch: expected {expected_email}, got {data.get('email')}")
                return False
            
            # Verify cac_verified field is present
            if 'cac_verified' in data:
                print_success(f"cac_verified field present: {data['cac_verified']}")
            else:
                print_error("cac_verified field missing")
                return False
            
            return True
        else:
            print_error(f"Auth me failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# ===== 2. PROTECTED DATA VERIFICATION =====

def test_protected_data_exists():
    """Verify protected users and gig exist in MongoDB"""
    print_test("Protected Data Verification")
    
    try:
        client = MongoClient(MONGO_URL)
        db = client[DB_NAME]
        
        # Check for protected users
        user1 = db.users.find_one({"email": "s.rayan@acad.ifma.edu.br"})
        user2 = db.users.find_one({"email": "clauderacosta@gmail.com"})
        
        if user1:
            print_success(f"✓ User found: s.rayan@acad.ifma.edu.br")
            print_info(f"  Name: {user1.get('full_name', 'N/A')}")
            print_info(f"  Type: {user1.get('profile_type', 'N/A')}")
        else:
            print_error("✗ User NOT found: s.rayan@acad.ifma.edu.br")
        
        if user2:
            print_success(f"✓ User found: clauderacosta@gmail.com")
            print_info(f"  Name: {user2.get('full_name', 'N/A')}")
            print_info(f"  Type: {user2.get('profile_type', 'N/A')}")
        else:
            print_error("✗ User NOT found: clauderacosta@gmail.com")
        
        # Check for protected gig
        gig = db.gigs.find_one({"id": "91882059-1a8e-400f-838f-db467f2d5574"})
        
        if gig:
            print_success(f"✓ Gig found: 91882059-1a8e-400f-838f-db467f2d5574")
            print_info(f"  Title: {gig.get('title', 'N/A')}")
            print_info(f"  Company: {gig.get('company_name', 'N/A')}")
            print_info(f"  Status: {gig.get('status', 'N/A')}")
            
            # Verify title matches
            if gig.get('title') == "Teste de pagamento (R$ 1)":
                print_success(f"  Title matches: 'Teste de pagamento (R$ 1)'")
            else:
                print_error(f"  Title mismatch: expected 'Teste de pagamento (R$ 1)', got '{gig.get('title')}'")
        else:
            print_error("✗ Gig NOT found: 91882059-1a8e-400f-838f-db467f2d5574")
        
        client.close()
        
        # Return true if all protected data exists
        return bool(user1 and user2 and gig)
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# ===== 3. CAC UPLOAD VALIDATION =====

def test_cac_upload_non_pdf(token):
    """Test POST /api/cac/upload with non-PDF file - should reject"""
    print_test("CAC Upload - Non-PDF Rejection")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        
        # Create a fake text file (not a PDF)
        fake_file = io.BytesIO(b"This is a text file, not a PDF")
        files = {'file': ('document.txt', fake_file, 'text/plain')}
        
        response = requests.post(
            f"{BASE_URL}/cac/upload",
            headers=headers,
            files=files,
            timeout=10
        )
        
        if response.status_code == 400:
            print_success("Non-PDF file correctly rejected with 400")
            
            # Check error message mentions PDF
            if "PDF" in response.text:
                print_success(f"Error message mentions PDF: {response.json().get('detail', '')}")
                return True
            else:
                print_error(f"Error message doesn't mention PDF: {response.text}")
                return False
        else:
            print_error(f"Expected 400, got {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_cac_upload_tiny_pdf(token):
    """Test POST /api/cac/upload with tiny PDF (< 500 bytes) - should reject"""
    print_test("CAC Upload - Tiny PDF Rejection")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        
        # Create a tiny PDF (less than 500 bytes)
        tiny_pdf = io.BytesIO(b"%PDF-1.4\n" + b"x" * 100)
        files = {'file': ('tiny.pdf', tiny_pdf, 'application/pdf')}
        
        response = requests.post(
            f"{BASE_URL}/cac/upload",
            headers=headers,
            files=files,
            timeout=10
        )
        
        if response.status_code == 400:
            print_success("Tiny PDF correctly rejected with 400")
            
            # Check error message mentions size
            if "pequeno" in response.text or "vazio" in response.text:
                print_success(f"Error message mentions size: {response.json().get('detail', '')}")
                return True
            else:
                print_error(f"Error message doesn't mention size: {response.text}")
                return False
        else:
            print_error(f"Expected 400, got {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# ===== 4. PAYPAL WEBHOOK ENDPOINT =====

def test_paypal_webhook_endpoint():
    """Test POST /api/payments/paypal/webhook - should respond (not 503)"""
    print_test("PayPal Webhook Endpoint")
    
    try:
        # Send empty body (will fail signature validation but endpoint should exist)
        response = requests.post(
            f"{BASE_URL}/payments/paypal/webhook",
            json={},
            timeout=10
        )
        
        print_info(f"Response status: {response.status_code}")
        print_info(f"Response body: {response.text[:200]}")
        
        if response.status_code == 503:
            print_error("Endpoint returned 503 - PAYPAL_WEBHOOK_ID not configured")
            return False
        elif response.status_code == 400:
            print_success("Endpoint exists and returned 400 (expected for invalid signature)")
            
            # Check if it's the right kind of 400 error
            detail = response.json().get('detail', '')
            if "Corpo inválido" in detail or "Assinatura" in detail or "inválida" in detail:
                print_success(f"Correct error type: {detail}")
                return True
            else:
                print_info(f"400 error with detail: {detail}")
                return True
        else:
            print_info(f"Endpoint returned {response.status_code} (not 503, so webhook is configured)")
            return True
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# ===== 5. GIG CRUD OPERATIONS =====

def test_list_gigs(token):
    """Test GET /api/gigs - should return at least 1 gig"""
    print_test("List Gigs")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        response = requests.get(
            f"{BASE_URL}/gigs",
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            gigs = response.json()
            print_success(f"Gigs endpoint returned 200")
            print_info(f"Number of gigs: {len(gigs)}")
            
            if len(gigs) >= 1:
                print_success("At least 1 gig exists (protected gig verified)")
                
                # Show first gig details
                if gigs:
                    first_gig = gigs[0]
                    print_info(f"First gig: {first_gig.get('title', 'N/A')}")
                    print_info(f"Company: {first_gig.get('company_name', 'N/A')}")
                    print_info(f"Status: {first_gig.get('status', 'N/A')}")
                
                return True
            else:
                print_error("No gigs found (expected at least the protected gig)")
                return False
        else:
            print_error(f"List gigs failed: {response.status_code} - {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def test_create_gig(token):
    """Test POST /api/gigs - create new gig as company user"""
    print_test("Create Gig")
    
    try:
        headers = {"Authorization": f"Bearer {token}"}
        
        gig_data = {
            "title": f"Test Gig {uuid.uuid4().hex[:8]}",
            "description": "This is a test gig created during cleanup verification",
            "location": "São Paulo, SP",
            "address": "Rua Teste, 123",
            "gig_date": "2026-02-15T10:00:00Z",
            "hours": "8h",
            "pay": 150.00,
            "tags": ["test", "cleanup"],
            "requirements": ["Test requirement"],
            "benefits": ["Test benefit"],
            "dress_code": "Casual",
            "contact_name": "Test Contact"
        }
        
        response = requests.post(
            f"{BASE_URL}/gigs",
            headers=headers,
            json=gig_data,
            timeout=10
        )
        
        if response.status_code == 200:
            gig = response.json()
            print_success("Gig created successfully")
            print_info(f"Gig ID: {gig.get('id', 'N/A')}")
            print_info(f"Title: {gig.get('title', 'N/A')}")
            print_info(f"Status: {gig.get('status', 'N/A')}")
            
            return True, gig.get('id')
        else:
            print_error(f"Create gig failed: {response.status_code} - {response.text}")
            return False, None
            
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False, None

# ===== CLEANUP =====

def cleanup_test_data(user_ids, gig_ids):
    """Clean up test users and gigs from MongoDB"""
    print_test("Cleanup Test Data")
    
    try:
        client = MongoClient(MONGO_URL)
        db = client[DB_NAME]
        
        # Delete test users
        for user_id in user_ids:
            result = db.users.delete_one({"id": user_id})
            if result.deleted_count > 0:
                print_success(f"Deleted test user: {user_id}")
            else:
                print_info(f"User not found (may have been deleted): {user_id}")
        
        # Delete test gigs
        for gig_id in gig_ids:
            result = db.gigs.delete_one({"id": gig_id})
            if result.deleted_count > 0:
                print_success(f"Deleted test gig: {gig_id}")
            else:
                print_info(f"Gig not found (may have been deleted): {gig_id}")
        
        # Delete test applications for these gigs
        if gig_ids:
            result = db.applications.delete_many({"gig_id": {"$in": gig_ids}})
            if result.deleted_count > 0:
                print_success(f"Deleted {result.deleted_count} test applications")
        
        client.close()
        print_success("Cleanup completed")
        return True
        
    except Exception as e:
        print_error(f"Cleanup exception: {str(e)}")
        return False

# ===== MAIN TEST RUNNER =====

def main():
    print("\n" + "="*70)
    print("SHIFT MATCH - POST-CLEANUP VERIFICATION TESTS")
    print("Testing: JWT_SECRET change, data cleanup, CAC validation")
    print("="*70)
    
    results = []
    test_user_ids = []
    test_gig_ids = []
    
    # Track tokens and emails for login tests
    company_token = None
    company_email = None
    company_password = "TestPass123!"
    freelancer_token = None
    freelancer_email = None
    freelancer_password = "TestPass123!"
    
    # ===== 1. BACKEND HEALTH AND AUTH =====
    print("\n" + "="*70)
    print("1. BACKEND HEALTH AND AUTH TESTS")
    print("="*70)
    
    # Test 1: Backend health
    result = test_backend_health()
    results.append(("Backend Health Check", result))
    
    # Test 2: Signup company
    result, company_token, company_id, company_email = test_signup_company()
    results.append(("Signup - Company User", result))
    if company_id:
        test_user_ids.append(company_id)
    
    # Test 3: Signup freelancer
    result, freelancer_token, freelancer_id, freelancer_email = test_signup_freelancer()
    results.append(("Signup - Freelancer User", result))
    if freelancer_id:
        test_user_ids.append(freelancer_id)
    
    # Test 4: Login company
    if company_email:
        result, login_token = test_login(company_email, company_password)
        results.append(("Login - Company User", result))
        if login_token:
            company_token = login_token  # Use fresh token
    else:
        results.append(("Login - Company User", False))
    
    # Test 5: Login freelancer
    if freelancer_email:
        result, login_token = test_login(freelancer_email, freelancer_password)
        results.append(("Login - Freelancer User", result))
        if login_token:
            freelancer_token = login_token  # Use fresh token
    else:
        results.append(("Login - Freelancer User", False))
    
    # Test 6: Auth me - company
    if company_token and company_email:
        result = test_auth_me(company_token, company_email)
        results.append(("Auth Me - Company (JWT_SECRET verification)", result))
    else:
        results.append(("Auth Me - Company (JWT_SECRET verification)", False))
    
    # Test 7: Auth me - freelancer
    if freelancer_token and freelancer_email:
        result = test_auth_me(freelancer_token, freelancer_email)
        results.append(("Auth Me - Freelancer (JWT_SECRET verification)", result))
    else:
        results.append(("Auth Me - Freelancer (JWT_SECRET verification)", False))
    
    # ===== 2. PROTECTED DATA VERIFICATION =====
    print("\n" + "="*70)
    print("2. PROTECTED DATA VERIFICATION")
    print("="*70)
    
    # Test 8: Protected data exists
    result = test_protected_data_exists()
    results.append(("Protected Data Exists (users + gig)", result))
    
    # ===== 3. CAC UPLOAD VALIDATION =====
    print("\n" + "="*70)
    print("3. CAC UPLOAD VALIDATION")
    print("="*70)
    
    # Test 9: CAC upload - non-PDF rejection
    if freelancer_token:
        result = test_cac_upload_non_pdf(freelancer_token)
        results.append(("CAC Upload - Non-PDF Rejection", result))
    else:
        results.append(("CAC Upload - Non-PDF Rejection", False))
    
    # Test 10: CAC upload - tiny PDF rejection
    if freelancer_token:
        result = test_cac_upload_tiny_pdf(freelancer_token)
        results.append(("CAC Upload - Tiny PDF Rejection", result))
    else:
        results.append(("CAC Upload - Tiny PDF Rejection", False))
    
    # ===== 4. PAYPAL WEBHOOK ENDPOINT =====
    print("\n" + "="*70)
    print("4. PAYPAL WEBHOOK ENDPOINT")
    print("="*70)
    
    # Test 11: PayPal webhook endpoint
    result = test_paypal_webhook_endpoint()
    results.append(("PayPal Webhook Endpoint (not 503)", result))
    
    # ===== 5. GIG CRUD OPERATIONS =====
    print("\n" + "="*70)
    print("5. GIG CRUD OPERATIONS")
    print("="*70)
    
    # Test 12: List gigs (use freelancer token to see all open gigs)
    if freelancer_token:
        result = test_list_gigs(freelancer_token)
        results.append(("List Gigs (at least 1 exists)", result))
    else:
        results.append(("List Gigs (at least 1 exists)", False))
    
    # Test 13: Create gig
    if company_token:
        result, gig_id = test_create_gig(company_token)
        results.append(("Create Gig", result))
        if gig_id:
            test_gig_ids.append(gig_id)
    else:
        results.append(("Create Gig", False))
    
    # ===== CLEANUP =====
    print("\n" + "="*70)
    print("6. CLEANUP")
    print("="*70)
    
    result = cleanup_test_data(test_user_ids, test_gig_ids)
    results.append(("Cleanup Test Data", result))
    
    # ===== SUMMARY =====
    print("\n" + "="*70)
    print("TEST SUMMARY")
    print("="*70)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    # Group results by category
    categories = {
        "Backend Health & Auth": [],
        "Protected Data": [],
        "CAC Upload Validation": [],
        "PayPal Webhook": [],
        "Gig CRUD": [],
        "Cleanup": []
    }
    
    for test_name, result in results:
        if "Backend Health" in test_name or "Signup" in test_name or "Login" in test_name or "Auth Me" in test_name:
            categories["Backend Health & Auth"].append((test_name, result))
        elif "Protected Data" in test_name:
            categories["Protected Data"].append((test_name, result))
        elif "CAC Upload" in test_name:
            categories["CAC Upload Validation"].append((test_name, result))
        elif "PayPal" in test_name:
            categories["PayPal Webhook"].append((test_name, result))
        elif "Gig" in test_name:
            categories["Gig CRUD"].append((test_name, result))
        elif "Cleanup" in test_name:
            categories["Cleanup"].append((test_name, result))
    
    for category, tests in categories.items():
        if tests:
            print(f"\n{category}:")
            for test_name, result in tests:
                status = "✅ PASS" if result else "❌ FAIL"
                print(f"  {status} - {test_name}")
    
    print("\n" + "="*70)
    print(f"TOTAL: {passed}/{total} tests passed")
    print("="*70)
    
    if passed == total:
        print("\n🎉 All post-cleanup verification tests passed!")
        sys.exit(0)
    else:
        print(f"\n⚠️  {total - passed} test(s) failed")
        sys.exit(1)

if __name__ == "__main__":
    main()
