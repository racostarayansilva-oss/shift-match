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
## user_problem_statement: "Adicionar ao perfil: nível de experiência (por anos), cargo/função como combo box com 20 cargos + Outros (mesma lista usada nos filtros de busca), e foto de perfil visível para todos."

## backend:
  - task: "Profile update: experience_years field + avatar propagation to others"
    implemented: true
    working: true
    file: "backend/server.py"
    priority: "high"
    needs_retesting: true
    status_history:
        -working: true
        -agent: "main"
        -comment: "Added experience_years to ProfileUpdate + signup doc. gig_applications and conversations now enrich freelancer/counterpart avatar fresh from users collection. Verified via curl: profile update returns category/experience_years/avatar_base64; conversations include counterpart_avatar; gig applications return fresh freelancer_avatar."

## frontend:
  - task: "Profile: photo (gallery+camera), Cargo/Função combo, Nível de experiência combo"
    implemented: true
    working: true
    file: "frontend/app/(tabs)/profile.tsx, frontend/src/components/SelectModal.tsx, frontend/src/roles.ts"
    priority: "high"
    needs_retesting: true
    status_history:
        -working: true
        -agent: "main"
        -comment: "Avatar with camera badge in edit mode (expo-image-picker gallery+camera w/ permission handling). Cargo/Função combo (20 roles + Outros) for freelancer; company keeps free-text Segmento. Experience combo (anos). Verified UI via screenshots: combos open and select correctly. Photo upload requires a real device (file dialog / camera not e2e testable on web)."
  - task: "Discover filter uses shared JOB_ROLES list"
    implemented: true
    working: "NA"
    file: "frontend/app/(tabs)/discover.tsx"
    priority: "medium"
    needs_retesting: true
    status_history:
        -working: "NA"
        -agent: "main"
        -comment: "Filter chips now = ['Todas', ...JOB_ROLES]; matchCategory matches role base word against gig title/tags. Needs UI verification that filtering returns expected gigs."
  - task: "Avatar visible to others (messages list, applicant cards)"
    implemented: true
    working: "NA"
    file: "frontend/app/(tabs)/messages.tsx, frontend/app/gig/[id].tsx"
    priority: "medium"
    needs_retesting: true
    status_history:
        -working: "NA"
        -agent: "main"
        -comment: "Conversation rows and applicant cards render counterpart/freelancer avatar image when present, else initials."

## metadata:
  created_by: "main_agent"
  version: "1.1"
  test_sequence: 3
  run_ui: false

## test_plan:
  current_focus:
    - "Profile update: experience_years field + avatar propagation to others"
    - "Profile: photo, Cargo/Função combo, Nível de experiência combo"
    - "Discover filter uses shared JOB_ROLES list"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

## agent_communication:
    -agent: "main"
    -message: "Implemented profile enhancements (experience by years, cargo combo w/ 20 roles + Outros shared with discover filter, profile photo base64 gallery+camera). Please test BACKEND profile PUT (category, experience_years, avatar_base64 persist) and that gig applications + conversations return fresh avatars. FRONTEND: login ana@demo.com/demo1234 (freelancer) -> Perfil -> Editar -> open Cargo combo select a role, open Experiência combo select, Salvar, confirm read view shows Cargo/Função + Experiência. Also test discover filter chips (select a role, list filters). Skip actual image file upload (device-only). Company login cafe@demo.com/demo1234 -> profile should show free-text Segmento (no combo). Credentials in /app/memory/test_credentials.md."
