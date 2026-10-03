#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================
## user_problem_statement: "CAC Verification: After freelancer signup, show mandatory CAC (Certidão de Antecedentes Criminais) verification screen. Instructions on how to get CAC from Gov.br, PDF-only upload, Gemini AI validation comparing name/CPF, loading animation, approved/rejected flows."

## backend:
  - task: "Profile update: experience_years field + avatar propagation to others"
    implemented: true
    working: true
    file: "backend/server.py"
    priority: "high"
    needs_retesting: false
  - task: "Public profile endpoint GET /api/profile/{user_id}"
    implemented: true
    working: true
    file: "backend/server.py"
    priority: "high"
    needs_retesting: false
  - task: "CAC upload endpoint POST /api/cac/upload with Gemini validation"
    implemented: true
    working: true
    file: "backend/server.py"
    priority: "high"
    needs_retesting: false
    status_history:
        -working: true
        -agent: "main"
        -comment: "New endpoint receives PDF, validates with Gemini (gemini-2.5-flash via emergentintegrations). Checks if doc is CAC, legible, compares name+CPF with user data. Tested with matching data (approved) and mismatched data (rejected). Sets cac_verified=true on approval."
        -working: true
        -agent: "testing"
        -comment: "TESTED - All file validation working correctly. Non-PDF files rejected with 400 and message 'Envie um arquivo PDF válido'. Too-small PDFs (<500 bytes) rejected with 400 and message 'Arquivo PDF muito pequeno ou vazio'. Endpoint correctly requires freelancer profile type. Gemini validation not tested (uses paid API credits as instructed). File type and size validation confirmed working."
  - task: "CAC status endpoint GET /api/cac/status"
    implemented: true
    working: true
    file: "backend/server.py"
    priority: "high"
    needs_retesting: false
    status_history:
        -working: true
        -agent: "main"
        -comment: "Returns cac_verified status for current user. Defaults to true if field missing (for existing users)."
        -working: true
        -agent: "testing"
        -comment: "TESTED - Endpoint working correctly. Returns cac_verified field in response. Tested with unverified freelancer (returns false), verified company (returns true), and existing verified user ana@demo.com (returns true). Default behavior for existing users confirmed working."
  - task: "CPF field in signup and profile"
    implemented: true
    working: true
    file: "backend/server.py"
    priority: "high"
    needs_retesting: false
    status_history:
        -working: true
        -agent: "main"
        -comment: "CPF field added to SignupRequest and ProfileUpdate. New freelancer signups have cac_verified=false, companies have cac_verified=true."
        -working: true
        -agent: "testing"
        -comment: "TESTED - CPF field working correctly in signup. Freelancer signup with CPF sets cac_verified=false and stores CPF correctly. Company signup (without CPF) sets cac_verified=true automatically. GET /api/auth/me includes both cac_verified and cpf fields. All signup logic working as expected."

## frontend:
  - task: "CAC verification screen /cac-verification"
    implemented: true
    working: true
    file: "frontend/app/cac-verification.tsx"
    priority: "high"
    needs_retesting: true
    status_history:
        -working: true
        -agent: "main"
        -comment: "Full CAC verification screen with 4 phases: instructions (step-by-step Gov.br guide), validating (animated loading), approved (success with green checkmark), rejected (error with retry and support contact). PDF-only upload via expo-document-picker. Support email: shiftmatch1@gmail.com."
  - task: "CPF field in signup form"
    implemented: true
    working: true
    file: "frontend/app/auth.tsx"
    priority: "high"
    needs_retesting: true
    status_history:
        -working: true
        -agent: "main"
        -comment: "CPF input field shown only for freelancer signup. Validation requires CPF before submit. After signup, freelancers redirect to /cac-verification instead of /discover."
  - task: "CAC gate in tabs layout"
    implemented: true
    working: true
    file: "frontend/app/(tabs)/_layout.tsx"
    priority: "high"
    needs_retesting: true
    status_history:
        -working: true
        -agent: "main"
        -comment: "Tabs layout checks cac_verified for freelancers. If false, redirects to /cac-verification. Existing users without field are not blocked."

## metadata:
  created_by: "main_agent"
  version: "1.4"
  test_sequence: 6
  run_ui: true

## test_plan:
  current_focus:
    - "CAC upload endpoint POST /api/cac/upload with Gemini validation"
    - "CAC verification screen /cac-verification"
    - "CPF field in signup form"
    - "CAC gate in tabs layout"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

## agent_communication:
    -agent: "main"
    -message: "Implemented CAC verification flow. BACKEND: POST /api/cac/upload (multipart PDF upload, Gemini validates), GET /api/cac/status, CPF in signup/profile. Already tested via curl: matching name+CPF = approved, mismatched = rejected, non-PDF rejected, too-small PDF rejected. FRONTEND: /cac-verification.tsx with instructions, upload, loading animation, success/failure screens. CPF field in signup for freelancers. Tabs layout redirects unverified freelancers. Tested via screenshots: signup shows CPF, new freelancer goes to CAC screen, existing verified user goes to Discover. Credentials: cafe@demo.com/demo1234 (company, verified), ana@demo.com/demo1234 (freelancer, verified). For testing unverified flow: create new freelancer signup which will have cac_verified=false."
    -agent: "testing"
    -message: "BACKEND TESTING COMPLETE - All CAC verification tests passed (14/14 total). Created comprehensive backend_test.py with 8 new CAC tests + 6 existing feature regression tests. CAC TEST RESULTS: ✅ Freelancer signup with CPF (cac_verified=false, CPF stored correctly). ✅ Company signup (cac_verified=true automatically). ✅ CAC status endpoint works for unverified freelancer (returns false), verified company (returns true), and existing verified user (returns true). ✅ Auth/me endpoint includes cac_verified and cpf fields. ✅ CAC upload rejects non-PDF files with correct error message. ✅ CAC upload rejects too-small PDFs with correct error message. ✅ Gemini validation not tested (uses paid API credits as instructed). REGRESSION TESTS: ✅ All existing features still working (login, public profile, state field, 404 handling). Backend logs show no errors. All API endpoints responding correctly."
    priority: "high"
    needs_retesting: true
    status_history:
        -working: true
        -agent: "main"
        -comment: "New screen showing photo, name, type, cargo, experience, city/state, bio, and star rating (average). Back button returns to previous screen. Tested via screenshot - all sections display correctly."
  - task: "Applicant card links to public profile"
    implemented: true
    working: true
    file: "frontend/app/gig/[id].tsx"
    priority: "high"
    needs_retesting: true
    status_history:
        -working: true
        -agent: "main"
        -comment: "Applicant avatar and name are now Pressable - tapping navigates to /profile/[id]. Tested via screenshot automation - clicking Ana Silva opens public profile."
  - task: "State field in profile edit form"
    implemented: true
    working: true
    file: "frontend/app/(tabs)/profile.tsx"
    priority: "medium"
    needs_retesting: true
    status_history:
        -working: true
        -agent: "main"
        -comment: "Added state field to edit form with placeholder 'Ex.: SP'. View mode shows city, state combined."

## metadata:
  created_by: "main_agent"
  version: "1.3"
  test_sequence: 5
  run_ui: true

## test_plan:
  current_focus:
    - "City filter on Discover screen"
    - "Public freelancer profile screen /profile/[id]"
    - "Applicant card links to public profile"
    - "State field in profile edit form"
    - "Public profile endpoint GET /api/profile/{user_id}"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

## agent_communication:
    -agent: "main"
    -message: "Implemented two new features: 1) City filter on Discover screen - TextInput above category chips that filters gigs by location field. 2) Public freelancer profile - new screen at /profile/[id] accessible by clicking on applicant name/avatar in gig detail. Shows photo, cargo, experience, city/state, bio, and average star rating. Also added 'state' field to freelancer profile (edit+view). Backend has new endpoint GET /api/profile/{user_id}. Please test: (A) BACKEND: GET /api/profile/{user_id} returns correct public data + rating. (B) FRONTEND: Login as freelancer ana@demo.com/demo1234 -> Discover screen has city search bar -> type 'SP' and see gigs filtered. Login as company cafe@demo.com/demo1234 -> open a gig -> click on applicant name -> public profile screen opens with all details. Also check profile tab edit mode has Estado field. Credentials in /app/memory/test_credentials.md."
    -agent: "testing"
    -message: "BACKEND TESTING COMPLETE - All tests passed (6/6). Created backend_test.py with comprehensive tests. Results: ✅ Public profile endpoint GET /api/profile/{user_id} works correctly - returns public data with rating aggregation, no sensitive fields exposed, proper 404 handling. ✅ State field integration works - profile update accepts and persists state field. Security verified: password_hash, email, phone not exposed in public profile. Rating aggregation confirmed working (company has 5.0 stars from 2 reviews). Minor note: Company profile in DB missing state/experience_years fields (data migration issue, code handles gracefully). FRONTEND TESTING: Not performed as per instructions (testing agent only tests backend). Main agent should verify frontend flows or request user confirmation."
    -agent: "testing"
    -message: "POST-CLEANUP VERIFICATION COMPLETE - All tests passed (14/14). Created backend_cleanup_test.py for comprehensive post-cleanup testing. RESULTS: ✅ Backend health check working. ✅ JWT_SECRET change verified - new signups and logins work correctly with new secret. ✅ Auth flow complete: company signup (auto-verified), freelancer signup (requires CAC), login, and /api/auth/me all working. ✅ Protected data verified in MongoDB: users s.rayan@acad.ifma.edu.br and clauderacosta@gmail.com exist, gig '91882059-1a8e-400f-838f-db467f2d5574' (Teste de pagamento R$ 1) exists. ✅ CAC upload validation: non-PDF files rejected with correct error, tiny PDFs (<500 bytes) rejected with correct error. ✅ PayPal webhook endpoint configured correctly (PAYPAL_WEBHOOK_ID loaded, returns 400 for invalid signature, not 503). ✅ Gig CRUD: GET /api/gigs returns protected gig for freelancers, POST /api/gigs creates new gigs successfully. ✅ Test cleanup successful. All backend APIs working correctly after major cleanup."

