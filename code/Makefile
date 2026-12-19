# Plain-make build (mirrors CMakeLists.txt). Prefer CMake; see README.txt.
#   make                 -> X11 build if libX11 is present, otherwise headless
#   make HEADLESS=1      -> force headless backend
BUILD ?= build
CXX ?= g++
CXXFLAGS ?= -std=c++20 -Wall -Wextra -O2
CPPFLAGS += -DCYBERSKATE_SOURCE_DIR=\"$(CURDIR)\" -DCYBERSKATE_ASSET_ROOT=\"$(abspath $(CURDIR)/..)\"
INCLUDES = -I . -I src -I Game -I Game/Player -I Game/Physics \
	-I Game/AI -I Game/World -I Game/Tricks \
	-I Game/UI -I Game/Save -I Game/Animation \
	-I Engine/Assets -I Engine/UI -I Engine/Math

SRCS = $(filter-out Engine/Render/Renderer.cpp,$(shell find src Game Engine -name '*.cpp'))
OBJS = $(patsubst %.cpp,$(BUILD)/%.o,$(SRCS))

ifeq ($(HEADLESS),1)
  DEFS = -DCYBERSKATE_HEADLESS=1
  LIBS =
else ifneq ($(wildcard /usr/lib/*/libX11.so /usr/lib/libX11.so),)
  DEFS =
  LIBS = -lX11
else
  DEFS = -DCYBERSKATE_HEADLESS=1
  LIBS =
endif

.PHONY: all clean check
all: $(BUILD)/cyberskate

$(BUILD)/cyberskate: $(OBJS)
	$(CXX) $(CXXFLAGS) -o $@ $(OBJS) $(LIBS)

$(BUILD)/%.o: %.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) $(CPPFLAGS) $(DEFS) $(INCLUDES) -MMD -MP -c $< -o $@

check: $(BUILD)/cyberskate
	cd $(BUILD) && ./cyberskate --check

-include $(OBJS:.o=.d)

clean:
	rm -rf $(BUILD)
