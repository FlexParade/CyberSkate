
#pragma once   #include <vector> #include <string>     namespace CyberSkate {     struct Bone {       std::string name;         int parent;     };       class Skeleton {   public:         void AddBone(         Bone bone     );     private:         std::vector<Bone> bones;     };     }  
