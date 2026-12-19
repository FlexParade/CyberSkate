
#pragma once   #include "AssetType.h"   #include <string>     namespace CyberSkate {   struct AssetData {       std::string id;         std::string path;         AssetType type;         bool loaded = false;     };     }  
