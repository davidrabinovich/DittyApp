cmake_minimum_required(VERSION 3.20)
project(DittyWorld LANGUAGES CXX)

set(world_dir Sources/DittyWorld/Vendor/World)
add_library(DittyWorld SHARED
    Sources/DittyWorld/DittyWorld.cpp
    ${world_dir}/cheaptrick.cpp
    ${world_dir}/common.cpp
    ${world_dir}/d4c.cpp
    ${world_dir}/dio.cpp
    ${world_dir}/fft.cpp
    ${world_dir}/matlabfunctions.cpp
    ${world_dir}/stonemask.cpp
    ${world_dir}/synthesis.cpp
)
target_include_directories(DittyWorld PUBLIC Sources/DittyWorld/include PRIVATE ${world_dir})
target_compile_features(DittyWorld PRIVATE cxx_std_11)
set_target_properties(DittyWorld PROPERTIES WINDOWS_EXPORT_ALL_SYMBOLS ON)
