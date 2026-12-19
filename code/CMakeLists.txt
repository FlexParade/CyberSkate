# CyberSkate - C++ build (Technical Director owned)
#
#   cmake -S . -B /tmp/cyberskate-build -DCMAKE_BUILD_TYPE=Release
#   cmake --build /tmp/cyberskate-build -j
#   ctest --test-dir /tmp/cyberskate-build --output-on-failure
#
# Options:
#   CYBERSKATE_HEADLESS   ON  -> no window system; renderer runs a virtual frame buffer
#                         AUTO (default) -> headless only when no window backend is found
#   CYBERSKATE_WARNINGS_AS_ERRORS  treat warnings as errors for Engine/src targets
#   CYBERSKATE_BUILD_TESTS         build the engine smoke test + register ctest checks
cmake_minimum_required(VERSION 3.20)
project(CyberSkate VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE RelWithDebInfo CACHE STRING "Build type" FORCE)
endif()

set(CYBERSKATE_HEADLESS "AUTO" CACHE STRING "Headless renderer backend: AUTO, ON or OFF")
set_property(CACHE CYBERSKATE_HEADLESS PROPERTY STRINGS AUTO ON OFF)
option(CYBERSKATE_WARNINGS_AS_ERRORS "Treat warnings as errors" OFF)
option(CYBERSKATE_BUILD_TESTS "Build smoke tests" ON)
set(CYBERSKATE_ASSET_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/.." CACHE PATH
    "Studio root that holds assets/, models/ and rigging-motion/")

# ---------------------------------------------------------------- backend ---
set(CYBERSKATE_BACKEND "headless")
if(WIN32)
  if(NOT CYBERSKATE_HEADLESS STREQUAL "ON")
    set(CYBERSKATE_BACKEND "win32")
  endif()
elseif(NOT CYBERSKATE_HEADLESS STREQUAL "ON")
  find_package(X11 QUIET)
  if(X11_FOUND)
    set(CYBERSKATE_BACKEND "x11")
  elseif(CYBERSKATE_HEADLESS STREQUAL "OFF")
    message(FATAL_ERROR "CYBERSKATE_HEADLESS=OFF but libX11 was not found (install libx11-dev)")
  endif()
endif()
message(STATUS "CyberSkate renderer backend: ${CYBERSKATE_BACKEND}")

# ---------------------------------------------------------------- sources ---
file(GLOB_RECURSE CYBERSKATE_ENGINE_SOURCES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/Engine/*.cpp")
# Engine/Render/Renderer.* is the legacy pre-StreetDemo renderer. It defines a second
# CyberSkate::Renderer and must not be linked with Engine/Core/Renderer.cpp.
list(FILTER CYBERSKATE_ENGINE_SOURCES EXCLUDE REGEX ".*/Engine/Render/Renderer\\.cpp$")
file(GLOB_RECURSE CYBERSKATE_GAME_SOURCES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/Game/*.cpp")
file(GLOB CYBERSKATE_SRC_SOURCES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp")
list(FILTER CYBERSKATE_SRC_SOURCES EXCLUDE REGEX ".*/src/main\\.cpp$")

set(CYBERSKATE_INCLUDE_DIRS
    "${CMAKE_CURRENT_SOURCE_DIR}"
    "${CMAKE_CURRENT_SOURCE_DIR}/src"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game/Player"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game/Physics"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game/AI"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game/World"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game/Tricks"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game/UI"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game/Save"
    "${CMAKE_CURRENT_SOURCE_DIR}/Game/Animation"
    "${CMAKE_CURRENT_SOURCE_DIR}/Engine/Assets"
    "${CMAKE_CURRENT_SOURCE_DIR}/Engine/UI"
    "${CMAKE_CURRENT_SOURCE_DIR}/Engine/Math")

if(MSVC)
  set(CYBERSKATE_WARN /W4)
  if(CYBERSKATE_WARNINGS_AS_ERRORS)
    list(APPEND CYBERSKATE_WARN /WX)
  endif()
else()
  set(CYBERSKATE_WARN -Wall -Wextra)
  if(CYBERSKATE_WARNINGS_AS_ERRORS)
    list(APPEND CYBERSKATE_WARN -Werror)
  endif()
endif()

# Engine + Game + mission code is one static library (Engine/Core/Application pulls in
# Game systems, so they cannot be split without an interface layer yet).
add_library(cyberskate_core STATIC
    ${CYBERSKATE_ENGINE_SOURCES} ${CYBERSKATE_GAME_SOURCES} ${CYBERSKATE_SRC_SOURCES})
add_library(CyberSkate::core ALIAS cyberskate_core)
target_include_directories(cyberskate_core PUBLIC ${CYBERSKATE_INCLUDE_DIRS})
target_compile_options(cyberskate_core PRIVATE ${CYBERSKATE_WARN})
target_compile_definitions(cyberskate_core PUBLIC
    CYBERSKATE_ASSET_ROOT="${CYBERSKATE_ASSET_ROOT}"
    CYBERSKATE_SOURCE_DIR="${CMAKE_CURRENT_SOURCE_DIR}")

if(CYBERSKATE_BACKEND STREQUAL "headless")
  target_compile_definitions(cyberskate_core PUBLIC CYBERSKATE_HEADLESS=1)
elseif(CYBERSKATE_BACKEND STREQUAL "x11")
  target_link_libraries(cyberskate_core PUBLIC X11::X11)
elseif(CYBERSKATE_BACKEND STREQUAL "win32")
  target_link_libraries(cyberskate_core PUBLIC user32 gdi32)
endif()

add_executable(CyberSkate "${CMAKE_CURRENT_SOURCE_DIR}/src/main.cpp")
target_link_libraries(CyberSkate PRIVATE cyberskate_core)
target_compile_options(CyberSkate PRIVATE ${CYBERSKATE_WARN})
set_target_properties(CyberSkate PROPERTIES OUTPUT_NAME cyberskate)

# ------------------------------------------------------------------ tests ---
if(CYBERSKATE_BUILD_TESTS)
  enable_testing()
  add_executable(cyberskate_engine_smoke "${CMAKE_CURRENT_SOURCE_DIR}/tests/EngineSmokeTest.cpp")
  target_link_libraries(cyberskate_engine_smoke PRIVATE cyberskate_core)
  target_compile_options(cyberskate_engine_smoke PRIVATE ${CYBERSKATE_WARN})
  add_test(NAME engine_smoke COMMAND cyberskate_engine_smoke)
  # Built-in game self-check (spawn, move, jump, land, grind, trick, mission, HUD, save).
  # Needs a window unless the headless backend is active.
  if(CYBERSKATE_BACKEND STREQUAL "headless")
    # Runs in the build dir so Saves/slot0.sav never lands in the source tree.
    add_test(NAME game_selfcheck COMMAND CyberSkate --check)
  endif()

  # Pod 4 skeletal skinning + AnimationController pose test (auto-wired when present).
  if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/tests/rig/SkinningAnimationTest.cpp")
    add_executable(cyberskate_skinning_animation "${CMAKE_CURRENT_SOURCE_DIR}/tests/rig/SkinningAnimationTest.cpp")
    target_link_libraries(cyberskate_skinning_animation PRIVATE cyberskate_core)
    target_compile_options(cyberskate_skinning_animation PRIVATE ${CYBERSKATE_WARN})
    add_test(NAME skinning_animation COMMAND cyberskate_skinning_animation)
  endif()

  # M4 12-rider / 6-gear parity + studio GLB resolution (Technical Director, auto-wired when present).
  if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/tests/roster/RosterParityTest.cpp")
    add_executable(cyberskate_roster_parity "${CMAKE_CURRENT_SOURCE_DIR}/tests/roster/RosterParityTest.cpp")
    target_link_libraries(cyberskate_roster_parity PRIVATE cyberskate_core)
    target_compile_options(cyberskate_roster_parity PRIVATE ${CYBERSKATE_WARN})
    add_test(NAME roster_parity COMMAND cyberskate_roster_parity)
  endif()

  # Lead Gameplay Engineer's C++ <-> WebDemo parity runner (auto-wired when present).
  if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/tests/gameplay/scenario_runner.cpp")
    add_executable(cyberskate_scenario_runner "${CMAKE_CURRENT_SOURCE_DIR}/tests/gameplay/scenario_runner.cpp")
    target_link_libraries(cyberskate_scenario_runner PRIVATE cyberskate_core)
    target_compile_options(cyberskate_scenario_runner PRIVATE ${CYBERSKATE_WARN})
    file(GLOB CYBERSKATE_SCENARIOS CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/tests/gameplay/scenarios/*.txt")
    foreach(scenario ${CYBERSKATE_SCENARIOS})
      get_filename_component(scenario_name "${scenario}" NAME_WE)
      add_test(NAME scenario_${scenario_name} COMMAND cyberskate_scenario_runner "${scenario}")
    endforeach()
  endif()
endif()
